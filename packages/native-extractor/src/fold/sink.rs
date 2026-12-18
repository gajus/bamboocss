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
        BinaryOperator, BindingPattern, CallExpression, Expression, JSXAttributeName,
        JSXElementName, ObjectExpression, ObjectPropertyKind, PropertyKind, Statement,
        VariableDeclarationKind,
    },
};
use oxc_semantic::{NodeId, Semantic};
use oxc_span::{GetSpan, Span};
use oxc_syntax::{number::ToJsString, symbol::SymbolId};
use std::{borrow::Cow, collections::HashMap};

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
    // `<Button>` is a binding, and a component may hand its `className` to `cx`. So may a lowercase
    // tag: React and Solid write any as an element, but Vue's JSX resolves one that is no HTML or SVG
    // tag it knows to a component, `<ds-button>` to `resolveComponent('ds-button')`. Only those
    // tags are elements everywhere; a custom element keeps its class registered, as a component does.
    matches!(&element.name, JSXElementName::Identifier(tag) if ELEMENT_TAGS.binary_search(&tag.name.as_str()).is_ok())
}

/// The tags Vue's JSX writes as elements, whatever is bound: `@vue/shared`'s `HTML_TAGS` and
/// `SVG_TAGS` (3.5), which `@vue/babel-plugin-jsx` reads. Sorted, for `binary_search`.
#[rustfmt::skip]
const ELEMENT_TAGS: [&str; 180] = [
    "a", "abbr", "address", "animate", "animateMotion", "animateTransform", "area", "article",
    "aside", "audio", "b", "base", "bdi", "bdo", "blockquote", "body", "br", "button", "canvas",
    "caption", "circle", "cite", "clipPath", "code", "col", "colgroup", "color-profile", "data",
    "datalist", "dd", "defs", "del", "desc", "details", "dfn", "dialog", "discard", "div", "dl",
    "dt", "ellipse", "em", "embed", "feBlend", "feColorMatrix", "feComponentTransfer",
    "feComposite", "feConvolveMatrix", "feDiffuseLighting", "feDisplacementMap", "feDistantLight",
    "feDropShadow", "feFlood", "feFuncA", "feFuncB", "feFuncG", "feFuncR", "feGaussianBlur",
    "feImage", "feMerge", "feMergeNode", "feMorphology", "feOffset", "fePointLight",
    "feSpecularLighting", "feSpotLight", "feTile", "feTurbulence", "fieldset", "figcaption",
    "figure", "filter", "footer", "foreignObject", "form", "g", "h1", "h2", "h3", "h4", "h5", "h6",
    "hatch", "hatchpath", "head", "header", "hgroup", "hr", "html", "i", "iframe", "image", "img",
    "input", "ins", "kbd", "label", "legend", "li", "line", "linearGradient", "link", "main",
    "map", "mark", "marker", "mask", "menu", "mesh", "meshgradient", "meshpatch", "meshrow",
    "meta", "metadata", "meter", "mpath", "nav", "noscript", "object", "ol", "optgroup", "option",
    "output", "p", "param", "path", "pattern", "picture", "polygon", "polyline", "pre", "progress",
    "q", "radialGradient", "rect", "rp", "rt", "ruby", "s", "samp", "script", "section", "select",
    "set", "small", "solidcolor", "source", "span", "stop", "strong", "style", "sub", "summary",
    "sup", "svg", "switch", "symbol", "table", "tbody", "td", "template", "text", "textPath",
    "textarea", "tfoot", "th", "thead", "time", "title", "tr", "track", "tspan", "u", "ul",
    "unknown", "use", "var", "video", "view", "wbr",
];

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
    properties: &StyleProperties,
    is_cx: &dyn Fn(&CallExpression<'_>) -> bool,
) -> Option<FoldSink> {
    let mut cx_reads = Vec::new();
    let mut element_read = false;
    let mut check_read = |node| {
        if matches!(flow(semantic, node), Flow::Element) {
            element_read = true;
            return Some(());
        }
        if !super::composed_by_cx(semantic.nodes(), node, is_cx) {
            return None;
        }
        cx_reads.push(utf16.span(semantic.nodes().kind(node).span()));
        Some(())
    };
    let destination = flow(semantic, call);
    match destination {
        Flow::Element => {}
        Flow::Binding(symbol) => {
            let scoping = semantic.scoping();
            if scoping.root_scope_flags().contains_direct_eval() {
                return None;
            }
            for reference in scoping.get_resolved_references(symbol) {
                let flags = reference.flags();
                if flags.is_write() {
                    return None;
                }
                if flags.is_value() && !flags.is_value_as_type() {
                    check_read(reference.node_id())?;
                }
            }
        }
        Flow::Elsewhere => {
            for &node in properties
                .by_call
                .get(&semantic.nodes().kind(call).span())?
            {
                check_read(node)?;
            }
        }
    }
    Some(FoldSink {
        span,
        binding: !matches!(destination, Flow::Element),
        element_read,
        cx_reads,
    })
}

/// Reads of a local style object, by the full member expression in this module.
/// A property can be composed exactly like a standalone style binding.
#[derive(Default)]
pub(super) struct StyleProperties {
    pub reads: HashMap<Span, FoldSpan>,
    pub lookups: HashMap<Span, Vec<FoldSpan>>,
    by_call: HashMap<Span, Vec<NodeId>>,
}

impl StyleProperties {
    /// Where the property whose value is the call at `span` is read: each read of it, and each
    /// lookup that may read it.
    pub(super) fn reads_of(&self, span: Span) -> Option<&[NodeId]> {
        self.by_call.get(&span).map(Vec::as_slice)
    }
}

pub(super) fn style_properties(
    facts: &super::ModuleFacts<'_>,
    utf16: &Utf16,
    bindings: &HashMap<SymbolId, super::BambooBinding>,
    entrypoints: &super::FoldEntrypoints<'_>,
) -> StyleProperties {
    let mut result = StyleProperties::default();
    let scoping = facts.semantic.scoping();
    if !entrypoints.compound_classes || scoping.root_scope_flags().contains_direct_eval() {
        return result;
    }
    // An exported object may be mutated or passed to a join in another module.
    for statement in &facts.program.body {
        let Statement::VariableDeclaration(declaration) = statement else {
            continue;
        };
        if declaration.kind != VariableDeclarationKind::Const {
            continue;
        }
        for declarator in &declaration.declarations {
            let BindingPattern::BindingIdentifier(id) = &declarator.id else {
                continue;
            };
            let Some(Expression::ObjectExpression(object)) =
                declarator.init.as_ref().map(super::unwrap)
            else {
                continue;
            };
            let Some(symbol) = id.symbol_id.get() else {
                continue;
            };
            let mut lookups = Vec::new();
            let Some(properties) = property_reads(facts.semantic, symbol, object, &mut lookups)
            else {
                continue;
            };
            // Only a closed set of style calls can answer every key. Unknown
            // readers or a non-style sibling leave the entire object alone.
            if !lookups.is_empty() {
                if properties.len() != object.properties.len()
                    || properties.len() >= super::style_choice::MAX_COMBINATIONS
                    || properties.iter().any(|(call, _)| {
                        super::style_call(call, scoping, bindings, entrypoints).is_none()
                    })
                    || lookups.iter().any(|&node| {
                        !super::composed_by_cx(facts.semantic.nodes(), node, |outer| {
                            super::is_cx_join(outer, scoping, bindings, entrypoints)
                        })
                    })
                {
                    continue;
                }
                for &node in &lookups {
                    result.lookups.insert(
                        facts.semantic.nodes().kind(node).span(),
                        properties
                            .iter()
                            .map(|(call, _)| utf16.span(call.span))
                            .collect(),
                    );
                }
            }
            for (call, mut reads) in properties {
                if lookups.is_empty()
                    && super::style_call(call, scoping, bindings, entrypoints).is_none()
                {
                    continue;
                }
                let span = utf16.span(call.span);
                for &node in &reads {
                    result
                        .reads
                        .insert(facts.semantic.nodes().kind(node).span(), span);
                }
                // A join that stays at runtime must keep every possible registration.
                reads.extend_from_slice(&lookups);
                result.by_call.insert(call.span, reads);
            }
        }
    }
    result
}

/// Prove the object never escapes and all its properties are ordinary data.
/// A receiver call exposes `this`. Only a direct argument can be a dynamic lookup.
fn property_reads<'a>(
    semantic: &Semantic<'_>,
    symbol: SymbolId,
    object: &'a ObjectExpression<'a>,
    lookups: &mut Vec<NodeId>,
) -> Option<Vec<(&'a CallExpression<'a>, Vec<NodeId>)>> {
    if !object.properties.iter().any(|item| {
        matches!(item,
        ObjectPropertyKind::ObjectProperty(property)
        if matches!(super::unwrap(&property.value), Expression::CallExpression(_)))
    }) {
        return None;
    }
    let mut keys = HashMap::new();
    let mut properties = Vec::new();
    for item in &object.properties {
        let ObjectPropertyKind::ObjectProperty(property) = item else {
            return None;
        };
        if property.method
            || property.kind != PropertyKind::Init
            || (property.computed
                && !matches!(property.key, oxc_ast::ast::PropertyKey::StringLiteral(_)))
        {
            return None;
        }
        // A number names the property JavaScript's `ToString` gives it: `1e21` is "1e+21", which
        // Rust's float formatting would spell out in full.
        let key = match &property.key {
            oxc_ast::ast::PropertyKey::NumericLiteral(number) => {
                Cow::Owned(number.value.to_js_string())
            }
            key => key.static_name()?,
        };
        let index = if let Expression::CallExpression(call) = super::unwrap(&property.value) {
            properties.push((call.as_ref(), Vec::new()));
            Some(properties.len() - 1)
        } else {
            None
        };
        if key == "__proto__" || keys.insert(key, index).is_some() {
            return None;
        }
    }
    let nodes = semantic.nodes();
    for reference in semantic.scoping().get_resolved_references(symbol) {
        if reference.flags().is_write() {
            return None;
        }
        if !reference.flags().is_value() || reference.flags().is_value_as_type() {
            continue;
        }
        let node = reference.node_id();
        let member = nodes.parent_id(node);
        let name = match nodes.kind(member) {
            AstKind::StaticMemberExpression(access) if !access.optional => {
                access.property.name.as_str()
            }
            AstKind::ComputedMemberExpression(access)
                if !access.optional && access.object.span() == nodes.kind(node).span() =>
            {
                match &access.expression {
                    Expression::StringLiteral(key) => key.value.as_str(),
                    Expression::TemplateLiteral(key) if key.expressions.is_empty() => {
                        key.single_quasi()?.as_str()
                    }
                    _ if access.span.start >= object.span.end
                        && matches!(nodes.parent_kind(member), AstKind::CallExpression(call) if call.callee.span() != access.span) =>
                    {
                        lookups.push(member);
                        continue;
                    }
                    _ => return None,
                }
            }
            _ => return None,
        };
        let span = nodes.kind(member).span();
        if span.start < object.span.end {
            return None;
        }
        // Only positions that consume a value, never a reference to the property.
        let mut value = member;
        while matches!(
            nodes.parent_kind(value),
            AstKind::ParenthesizedExpression(_)
                | AstKind::TSAsExpression(_)
                | AstKind::TSSatisfiesExpression(_)
                | AstKind::TSNonNullExpression(_)
                | AstKind::TSTypeAssertion(_)
        ) {
            value = nodes.parent_id(value);
        }
        let span = nodes.kind(value).span();
        match nodes.parent_kind(value) {
            AstKind::JSXExpressionContainer(_)
            | AstKind::ReturnStatement(_)
            | AstKind::ConditionalExpression(_)
            | AstKind::LogicalExpression(_)
            | AstKind::BinaryExpression(_)
            | AstKind::TemplateLiteral(_)
            | AstKind::ArrayExpression(_) => {}
            AstKind::CallExpression(call) if call.callee.span() != span => {}
            AstKind::VariableDeclarator(decl)
                if decl.init.as_ref().map(GetSpan::span) == Some(span) => {}
            _ => return None,
        }
        if let Some(index) = keys.get(name)? {
            properties[*index].1.push(member);
        }
    }
    Some(properties)
}

#[cfg(test)]
mod tests {
    #[test]
    fn element_tags_are_sorted_for_binary_search() {
        assert!(super::ELEMENT_TAGS.windows(2).all(|pair| pair[0] < pair[1]));
    }
}
