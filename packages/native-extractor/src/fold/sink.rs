//! Where the class string a call returns ends up, for the compiler to name it by one class.
//!
//! The runtime `cx` merges classes by reading their names, so a class string has to stay a list of
//! atoms wherever one can reach it. One that reaches nothing but the `className` of an element —
//! `<div className={css({ … })}>` — is read by nobody but the browser, and the compiler may write
//! one class standing for all of its atoms instead.
//!
//! A class string is joined there only as text, by a template or `+`, or chosen whole by a
//! condition: anything else around it, a call above all, may hand it to a `cx`.

use oxc_ast::{
    AstKind,
    ast::{
        BinaryOperator, BindingPattern, CallExpression, JSXAttributeName, JSXElementName,
        VariableDeclarationKind,
    },
};
use oxc_semantic::{NodeId, Semantic};
use oxc_span::{GetSpan, Span};
use oxc_syntax::symbol::SymbolId;

use crate::offsets::Utf16;

use super::model::{FoldSink, FoldSpan};

/// Where the value at a node goes.
enum Flow {
    /// The `className` or `class` of an intrinsic element, and nowhere else.
    Element,
    /// The initializer of a module-scope `const` nothing exports.
    Binding(SymbolId),
    /// Anywhere else.
    Elsewhere,
}

/// Where the value of the expression at `node` goes, followed through what passes it on unread.
fn flow(semantic: &Semantic<'_>, node: NodeId) -> Flow {
    let nodes = semantic.nodes();
    let mut current = node;
    loop {
        let span = nodes.kind(current).span();
        let parent = nodes.parent_id(current);
        if parent == current {
            return Flow::Elsewhere;
        }
        match nodes.kind(parent) {
            AstKind::ParenthesizedExpression(_)
            | AstKind::TSAsExpression(_)
            | AstKind::TSSatisfiesExpression(_)
            | AstKind::TSNonNullExpression(_)
            | AstKind::TSTypeAssertion(_)
            // Either side may be the value, and neither is read as anything but a class.
            | AstKind::LogicalExpression(_)
            // An expression of a template that is no tagged template's: joined as text.
            | AstKind::TemplateLiteral(_) => current = parent,
            AstKind::ConditionalExpression(conditional) if conditional.test.span() != span => {
                current = parent
            }
            AstKind::BinaryExpression(binary) if binary.operator == BinaryOperator::Addition => {
                current = parent
            }
            AstKind::JSXExpressionContainer(_) => {
                return if is_element_class(semantic, nodes.parent_id(parent)) {
                    Flow::Element
                } else {
                    Flow::Elsewhere
                };
            }
            AstKind::VariableDeclarator(declarator) => {
                return match module_const(semantic, parent, declarator, span) {
                    Some(symbol) => Flow::Binding(symbol),
                    None => Flow::Elsewhere,
                };
            }
            _ => return Flow::Elsewhere,
        }
    }
}

/// Only a bare identifier as the entire class expression. In particular a forwarded
/// component prop, a runtime join or a getter must keep reading the actual import.
pub(super) fn element_read(semantic: &Semantic<'_>, node: NodeId) -> bool {
    let nodes = semantic.nodes();
    let parent = nodes.parent_id(node);
    matches!(nodes.kind(node), AstKind::IdentifierReference(_))
        && matches!(nodes.kind(parent), AstKind::JSXExpressionContainer(_))
        && is_element_class(semantic, nodes.parent_id(parent))
}

/// Whether `attribute` is the `className` or `class` attribute of an intrinsic element, `<div>`.
fn is_element_class(semantic: &Semantic<'_>, attribute: NodeId) -> bool {
    let nodes = semantic.nodes();
    let AstKind::JSXAttribute(attribute_node) = nodes.kind(attribute) else {
        return false;
    };
    let JSXAttributeName::Identifier(name) = &attribute_node.name else {
        return false;
    };
    if name.name != "className" && name.name != "class" {
        return false;
    }
    let AstKind::JSXOpeningElement(element) = nodes.kind(nodes.parent_id(attribute)) else {
        return false;
    };
    // A lowercase tag. `<Button>` is a binding, and a component may hand its `className` to `cx`.
    matches!(element.name, JSXElementName::Identifier(_))
}

/// The binding `declarator` declares, where it is a module-scope `const` of one name initialised
/// with the value at `init`, and nothing exports it.
fn module_const(
    semantic: &Semantic<'_>,
    declarator_node: NodeId,
    declarator: &oxc_ast::ast::VariableDeclarator<'_>,
    init: Span,
) -> Option<SymbolId> {
    let nodes = semantic.nodes();
    if declarator.init.as_ref().map(GetSpan::span) != Some(init) {
        return None;
    }
    let BindingPattern::BindingIdentifier(id) = &declarator.id else {
        return None;
    };
    let declaration = nodes.parent_id(declarator_node);
    let AstKind::VariableDeclaration(declaration_node) = nodes.kind(declaration) else {
        return None;
    };
    if declaration_node.kind != VariableDeclarationKind::Const {
        return None;
    }
    // Directly in the program: exported, another module may join it with `cx`.
    if !matches!(
        nodes.kind(nodes.parent_id(declaration)),
        AstKind::Program(_)
    ) {
        return None;
    }
    id.symbol_id.get()
}

/// Where the class string of the call at `call` ends up, where that is nowhere a `cx` can read it
/// unless a `cx()` the compiler composes reads it there: `None` anywhere else.
///
/// A binding's every read has to reach an element, or be an argument a `cx()` composes. Such a
/// `cx()` reads the binding's declarations rather than its string where the compiler composes it,
/// so the read is named, for the compiler to tell.
pub(super) fn class_sink(
    semantic: &Semantic<'_>,
    call: NodeId,
    span: FoldSpan,
    utf16: &Utf16,
    is_cx: &dyn Fn(&CallExpression<'_>) -> bool,
) -> Option<FoldSink> {
    match flow(semantic, call) {
        Flow::Element => Some(FoldSink {
            span,
            binding: false,
            cx_reads: Vec::new(),
        }),
        Flow::Binding(symbol) => {
            let scoping = semantic.scoping();
            let mut cx_reads: Vec<FoldSpan> = Vec::new();
            if scoping.root_scope_flags().contains_direct_eval() {
                return None;
            }
            for reference in scoping.get_resolved_references(symbol) {
                let flags = reference.flags();
                if flags.is_write() {
                    return None;
                }
                if !flags.is_value() || flags.is_value_as_type() {
                    continue;
                }
                let node = reference.node_id();
                if matches!(flow(semantic, node), Flow::Element) {
                    continue;
                }
                if !super::composed_by_cx(semantic.nodes(), node, is_cx) {
                    return None;
                }
                cx_reads.push(utf16.span(semantic.nodes().kind(node).span()));
            }
            // An unread local const cannot reach a runtime join either.
            Some(FoldSink {
                span,
                binding: true,
                cx_reads,
            })
        }
        Flow::Elsewhere => None,
    }
}
