//! Components the fold writes out where they are used. See `FoldInline`.
//!
//! A component is written out when it is a function of its props returning one element whose
//! attributes are literals, props and a class composed as `cx()` composes one: styles the build
//! knows exactly, literal classes, props, and conditions over props and literals. Its children are
//! none, or the `children` prop. Anything else, a hook, a call, a statement before the `return`, a
//! read of something the element's module does not have, keeps the component a component.
//!
//! The element is then that component's element, with each prop it reads replaced by what the
//! element passes for it, down through every component it renders, to an intrinsic one: one
//! element, its class one `cx()` over what each level gave it, which the fold composes as it
//! composes one written so. `cx(a, cx(b, c))` is `cx(a, b, c)`, which is what makes that sound.

use std::{
    collections::{BTreeSet, HashMap, HashSet},
    path::Path,
    sync::Arc,
};

use oxc_allocator::Allocator;
use oxc_ast::{
    AstKind,
    ast::{
        ArrowFunctionBody, ArrowFunctionExpression, AssignmentExpression, AwaitExpression,
        BinaryExpression, BinaryOperator, BindingPattern, CallExpression, Class, Declaration,
        ExportDefaultDeclarationKind, Expression, FormalParameters, Function, FunctionBody,
        IdentifierReference, ImportDeclarationSpecifier, ImportExpression, JSXAttribute,
        JSXAttributeItem, JSXAttributeName, JSXAttributeValue, JSXChild, JSXElement,
        JSXElementName, JSXFragment, LogicalOperator, MemberExpression, NewExpression,
        ObjectPropertyKind, Program, PropertyKind, SpreadElement, Statement,
        TaggedTemplateExpression, UnaryExpression, UnaryOperator, UpdateExpression,
        VariableDeclaration, VariableDeclarationKind, YieldExpression,
    },
};
use oxc_ast_visit::{Visit, walk};
use oxc_semantic::{Scoping, Semantic, SemanticBuilder};
use oxc_span::{GetSpan, Span};
use oxc_syntax::{
    node::NodeId,
    scope::{ScopeFlags, ScopeId},
    symbol::SymbolId,
};

use super::{
    BambooBinding, CxConditions, CxScope, FoldEntrypoints, ModuleFacts, ModuleStyle,
    argument_values, classify_callee, collect_bamboo_bindings,
    condition::{plain_read, runs_nothing},
    cx_argument, cx_expression, cx_leaf,
    exact::{Exactness, unwrap},
    forget_conditions, imported_recipe_bindings, is_raw_callee, module_export_name, named_styles,
    recipe_definitions, shadowed_at, style_definitions,
};
use crate::cache::SharedCache;
use crate::evaluator::{FileEvaluator, ProjectEvaluator, normalize_path};
use crate::fold::model::{
    FoldBindingExport, FoldCall, FoldCondition, FoldCxArgument, FoldImportedRecipe,
    FoldImportedStyle, FoldInline, FoldInlineAttribute, FoldInlineImport, FoldSelection,
    FoldSelectionProperty, FoldSpan, FoldTemplate, FoldTemplatePart,
};
use crate::offsets::Utf16;

/// The name a module's anonymous default export is kept under.
const DEFAULT: &str = "*default*";
/// The prop an element gives a component its ref by, which React hands `forwardRef()` apart.
const REF: &str = "ref";

/// Components nest no deeper than this, which a component rendering itself would.
const DEPTH: u32 = 16;

/// A primitive, as a component writes one or an element passes one.
#[derive(Clone, PartialEq)]
enum Lit {
    Str(String),
    Num(f64),
    Bool(bool),
    Null,
    Undefined,
}

impl Lit {
    fn truthy(&self) -> bool {
        match self {
            Lit::Str(value) => !value.is_empty(),
            Lit::Num(value) => *value != 0.0 && !value.is_nan(),
            Lit::Bool(value) => *value,
            Lit::Null | Lit::Undefined => false,
        }
    }

    fn nullish(&self) -> bool {
        matches!(self, Lit::Null | Lit::Undefined)
    }

    /// `===`: `0 === -0`, and no `NaN` is ever written here.
    fn strictly_equals(&self, other: &Self) -> bool {
        match (self, other) {
            (Lit::Str(a), Lit::Str(b)) => a == b,
            (Lit::Num(a), Lit::Num(b)) => a == b,
            (Lit::Bool(a), Lit::Bool(b)) => a == b,
            (Lit::Null, Lit::Null) | (Lit::Undefined, Lit::Undefined) => true,
            _ => false,
        }
    }

    /// As `FoldCondition::literal` writes it, so a condition the element asks and one the
    /// component asks compare their literals as text alike.
    fn key(&self) -> String {
        match self {
            Lit::Str(value) => serde_json::Value::from(value.as_str()).to_string(),
            Lit::Num(value) => crate::evaluator::js_number_string(*value),
            Lit::Bool(value) => value.to_string(),
            Lit::Null => "null".into(),
            Lit::Undefined => "undefined".into(),
        }
    }

    /// As JSON, which a recipe's selection is given in: `undefined` as nothing at all.
    fn json(&self) -> serde_json::Value {
        match self {
            Lit::Str(value) => value.as_str().into(),
            Lit::Num(value) => serde_json::Number::from_f64(*value)
                .map_or(serde_json::Value::Null, serde_json::Value::Number),
            Lit::Bool(value) => (*value).into(),
            Lit::Null | Lit::Undefined => serde_json::Value::Null,
        }
    }

    /// As code, `undefined` as `void 0`, which no binding at the element can shadow.
    fn source(&self) -> String {
        match self {
            Lit::Undefined => "void 0".into(),
            Lit::Num(value) if *value < 0.0 => format!("({})", self.key()),
            _ => self.key(),
        }
    }
}

/// A primitive written as one: a string with no lone surrogate, a finite number, negated or not,
/// `true`, `false`, `null`, and the global `undefined`.
fn literal_of(expression: &Expression<'_>, scoping: &Scoping) -> Option<Lit> {
    match unwrap(expression) {
        Expression::StringLiteral(literal) if !literal.lone_surrogates => {
            Some(Lit::Str(literal.value.to_string()))
        }
        Expression::TemplateLiteral(template)
            if template.expressions.is_empty()
                && template.quasis.iter().all(|quasi| !quasi.lone_surrogates) =>
        {
            template
                .single_quasi()
                .map(|value| Lit::Str(value.to_string()))
        }
        Expression::NumericLiteral(literal) if literal.value.is_finite() => {
            Some(Lit::Num(literal.value))
        }
        Expression::UnaryExpression(unary) if unary.operator == UnaryOperator::UnaryNegation => {
            match unwrap(&unary.argument) {
                Expression::NumericLiteral(literal) if literal.value.is_finite() => {
                    Some(Lit::Num(-literal.value))
                }
                _ => None,
            }
        }
        Expression::BooleanLiteral(literal) => Some(Lit::Bool(literal.value)),
        Expression::NullLiteral(_) => Some(Lit::Null),
        Expression::Identifier(identifier)
            if identifier.name == "undefined"
                && identifier.reference_id.get().is_some_and(|reference| {
                    scoping.get_reference(reference).symbol_id().is_none()
                }) =>
        {
            Some(Lit::Undefined)
        }
        _ => None,
    }
}

fn resolve(scoping: &Scoping, identifier: &IdentifierReference<'_>) -> Option<SymbolId> {
    identifier
        .reference_id
        .get()
        .and_then(|reference| scoping.get_reference(reference).symbol_id())
}

/// A condition over literals and `L`s, with nothing to run but the reads it makes: a prop's name
/// in a component, what the element passes for it once written out.
#[derive(Clone)]
enum Test<L> {
    Lit(Lit),
    Leaf(L),
    Not(Box<Test<L>>),
    /// `===`, or `!==` where `true`.
    Equal(Box<Test<L>>, Box<Test<L>>, bool),
    Logical(LogicalOperator, Box<Test<L>>, Box<Test<L>>),
    Choice(Box<Test<L>>, Box<Test<L>>, Box<Test<L>>),
}

impl<L> Test<L> {
    /// The same condition, every answer the literals in it give decided.
    fn simplified(self) -> Self {
        match self {
            Test::Not(value) => match value.simplified() {
                Test::Lit(value) => Test::Lit(Lit::Bool(!value.truthy())),
                value => Test::Not(Box::new(value)),
            },
            Test::Equal(left, right, negated) => match (left.simplified(), right.simplified()) {
                (Test::Lit(left), Test::Lit(right)) => {
                    Test::Lit(Lit::Bool(left.strictly_equals(&right) != negated))
                }
                (left, right) => Test::Equal(Box::new(left), Box::new(right), negated),
            },
            Test::Logical(operator, left, right) => {
                let left = left.simplified();
                match (&left, operator) {
                    (Test::Lit(value), LogicalOperator::And) if value.truthy() => {
                        right.simplified()
                    }
                    (Test::Lit(value), LogicalOperator::Or) if !value.truthy() => {
                        right.simplified()
                    }
                    (Test::Lit(value), LogicalOperator::Coalesce) if value.nullish() => {
                        right.simplified()
                    }
                    (Test::Lit(_), _) => left,
                    _ => Test::Logical(operator, Box::new(left), Box::new(right.simplified())),
                }
            }
            Test::Choice(test, consequent, alternate) => match test.simplified() {
                Test::Lit(value) if value.truthy() => consequent.simplified(),
                Test::Lit(_) => alternate.simplified(),
                test => Test::Choice(
                    Box::new(test),
                    Box::new(consequent.simplified()),
                    Box::new(alternate.simplified()),
                ),
            },
            other => other,
        }
    }
}

/// How a component takes its props.
enum Shape {
    /// It takes none.
    None,
    /// `(props)`, read as `props.key`.
    Object,
    /// `({ key, other = 'a', ...rest })`: each key it names, with its default.
    Destructured {
        keys: Vec<(String, Option<Lit>)>,
        rest: bool,
    },
    /// `(props)`, split by `recipe.splitVariantProps(props)` before the element: the recipe's
    /// variant keys, which the rest it binds does not hold. See `Reader::split`.
    Split { keys: Vec<String> },
}

enum Tag {
    Intrinsic(String),
    /// A binding of the module declaring the component: another component, or one it does not
    /// write out.
    Named(String),
}

enum Value {
    Lit(Lit),
    /// A string the JSX writes with an entity in it, `"a &amp; b"`: copied as it is written.
    Text(String),
    Prop(String),
    /// A condition over props and literals, `isActive ? 0 : -1`, its value what it answers.
    Test(Test<String>),
    /// A function the module declares at its top, `onKeyDown={handleKeyDown}`. See
    /// `Reader::binding`.
    Binding(Binding),
}

/// A function bound at the top of the module declaring a component, which an element of that
/// module can name where nothing shadows it: never reassigned, and never `undefined`.
#[derive(Clone)]
struct Binding {
    name: String,
    symbol: SymbolId,
    /// Where its value is there: `0` for a function declaration, hoisted, and the end of its
    /// declaration for a `const`, whose value is read too early before.
    from: u32,
    /// A function declaration with a body, which an element in another module may name where the
    /// build lets the module export it for that (`binding_exports`). Initialized when the module
    /// is, so read through an import it is there even in a cycle, which a `const` is not.
    exportable: bool,
}

/// The name a module exports one of its functions by for a module writing out one of its
/// components to import, `__bambooFn_handleKeyDown`. See `Inliner::binding_exports`.
fn binding_export_name(name: &str) -> String {
    format!("__bambooFn_{name}")
}

/// Whether a module importing a function `file` declares, to name it in an element written out
/// from one of its components, finds it exported for that: the module is one the compiler folds as
/// it folds its importers, an ES module naming a Bamboo entrypoint, which runs wherever they do.
/// What the Vite plugin folds is narrower than what this reads, so it is spelled as the plugin
/// spells it: a path holding `node_modules` anywhere is not folded, and would export nothing.
///
/// Not a module saying where it runs, `'use client'` or `'use server'`, which would hand a server
/// component a reference to a function it cannot pass an element. Nor a story or a fixture, whose
/// every export Storybook and Cosmos render as one: nothing else imports their components anyway.
fn exports_functions(file: &str, program: &Program<'_>, names_entrypoint: bool) -> bool {
    let path = Path::new(file);
    let script = path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| matches!(extension, "js" | "jsx" | "ts" | "tsx" | "mjs" | "mts"));
    let enumerated = path
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| {
            [".stories.", ".story.", ".fixture."]
                .iter()
                .any(|kind| name.contains(kind))
        })
        || path
            .components()
            .any(|component| component.as_os_str() == "__fixtures__");
    script
        && names_entrypoint
        && !enumerated
        && !file.contains("node_modules")
        && !file.contains(".__bamboo__.")
        && !program
            .directives
            .iter()
            .any(|directive| matches!(directive.directive.as_str(), "use client" | "use server"))
}

/// A function declared at the top of the module with a body, which no code ever reassigns: what
/// `Reader::binding` reads, as a function declaration.
fn declared_function(semantic: &Semantic<'_>, symbol: SymbolId) -> bool {
    let scoping = semantic.scoping();
    scoping.symbol_scope_id(symbol) == scoping.root_scope_id()
        && !scoping.symbol_is_mutated(symbol)
        && matches!(
            semantic.nodes().kind(scoping.symbol_declaration(symbol)),
            AstKind::Function(function)
                if function.is_declaration() && function.body.is_some() && !function.declare
        )
}

/// The functions a module may export for a module writing one of its components out: each a
/// function its top declares (`declared_function`), which an attribute names as it is, in a
/// top-level statement reached from what it exports through the names each such statement reads.
///
/// Read off the text alone, it holds every function a module writing a component of it out names
/// (`Flow::Export`): that module reaches the component from an export, and its element, template,
/// what it renders and what it wraps (`memo(Tabs)`) through names, all within this, whatever it
/// then makes of the component's styles. So what this module exports hangs on no other module,
/// which a watch rebuilding one and not the other would otherwise part. It holds more where a
/// component no module writes out, a stateful one or one only its own module renders, names one;
/// an export nothing imports, which a bundle drops.
fn attribute_functions(semantic: &Semantic<'_>, program: &Program<'_>) -> BTreeSet<String> {
    let scoping = semantic.scoping();
    let nodes = semantic.nodes();
    let root = scoping.root_scope_id();
    let body = &program.body;
    // The index of the top-level statement holding a span.
    let statement = |span: Span| {
        let index = body.partition_point(|statement| statement.span().end <= span.start);
        body.get(index)
            .is_some_and(|statement| statement.span().start <= span.start)
            .then_some(index)
    };
    let declaring = |symbol: SymbolId| {
        statement(
            nodes
                .get_node(scoping.symbol_declaration(symbol))
                .kind()
                .span(),
        )
    };
    let mut named: HashMap<usize, Vec<&str>> = HashMap::new();
    for node in nodes.iter() {
        let AstKind::JSXAttribute(attribute) = node.kind() else {
            continue;
        };
        let Some(JSXAttributeValue::ExpressionContainer(container)) = &attribute.value else {
            continue;
        };
        let Some(Expression::Identifier(identifier)) =
            container.expression.as_expression().map(unwrap)
        else {
            continue;
        };
        if let Some(symbol) = resolve(scoping, identifier)
            && declared_function(semantic, symbol)
            && let Some(at) = statement(attribute.span)
        {
            named.entry(at).or_default().push(identifier.name.as_str());
        }
    }
    if named.is_empty() {
        return BTreeSet::new();
    }
    // What each statement reads of those declaring the module's names.
    let mut reads: HashMap<usize, Vec<usize>> = HashMap::new();
    for symbol in scoping.iter_bindings_in(root) {
        let Some(declared) = declaring(symbol) else {
            continue;
        };
        for reference in scoping.get_resolved_references(symbol) {
            if let Some(from) = statement(nodes.get_node(reference.node_id()).kind().span())
                && from != declared
            {
                reads.entry(from).or_default().push(declared);
            }
        }
    }
    let (_, exports, ..) = table(program);
    let mut pending: Vec<usize> = exports
        .values()
        .filter_map(|local| match local.as_str() {
            // `export * as ns`, which names no statement of this module.
            "" => None,
            DEFAULT => body
                .iter()
                .position(|statement| matches!(statement, Statement::ExportDefaultDeclaration(_))),
            local => scoping.get_binding(root, local.into()).and_then(declaring),
        })
        .collect();
    let mut seen = HashSet::new();
    let mut functions = BTreeSet::new();
    while let Some(at) = pending.pop() {
        if !seen.insert(at) {
            continue;
        }
        functions.extend(
            named
                .get(&at)
                .into_iter()
                .flatten()
                .map(|name| name.to_string()),
        );
        pending.extend(reads.get(&at).into_iter().flatten().copied());
    }
    functions
}

enum Attribute {
    Value {
        name: String,
        value: Value,
    },
    /// `className={cx(base, className)}`: what the class composes.
    Class {
        name: String,
        parts: Vec<Part>,
    },
    /// `{...rest}`, every prop the component does not name.
    Rest,
}

/// One argument of a class as `cx()` reads it, in the module declaring the component.
enum Part {
    /// An exact style, with the modules it was read from besides the one declaring it.
    Style(Arc<ModuleStyle>, Arc<[String]>),
    Literal(String),
    Prop(String),
    When(Test<String>, Vec<Part>),
    Choose(Test<String>, Vec<Part>, Vec<Part>),
    /// `button({ tone, size: 'sm' })`: the variants it selects, in the order it writes them.
    Recipe(Arc<Recipe>, Vec<(String, Pick)>),
}

/// What a component selects a recipe's variant by.
enum Pick {
    Lit(Lit),
    Prop(String),
}

/// A `cva()` recipe a component's class calls, as the element's module is given it: by its config,
/// read where it is declared, or by the name of a recipe of the config. See `FoldImportedRecipe`.
pub(super) struct Recipe {
    config: Option<serde_json::Value>,
    config_recipe: Option<String>,
    file_path: String,
    name: String,
    dependencies: Vec<String>,
}

impl Recipe {
    /// The keys `splitVariantProps` splits by: those of the config's `variants`, as the module's
    /// own fold reads them where it lowers the call to `splitProps`.
    fn variant_keys(&self) -> Option<Vec<String>> {
        match self.config.as_ref()?.get("variants") {
            None | Some(serde_json::Value::Null) => Some(Vec::new()),
            Some(serde_json::Value::Object(variants)) => Some(variants.keys().cloned().collect()),
            Some(_) => None,
        }
    }
}

/// The `cva()` recipes a module binds at module scope, declared there or imported, by symbol: what
/// a class of one of its components can call. Not a slot recipe, which returns an object rather
/// than a class, nor a name declared twice.
pub(super) fn recipe_bindings<'a>(
    facts: &ModuleFacts<'a>,
    bindings: &HashMap<SymbolId, BambooBinding>,
    file: &str,
    evaluator: &mut FileEvaluator<'a, '_, '_>,
    imported: &[super::ImportedRecipe],
) -> HashMap<SymbolId, Arc<Recipe>> {
    let scoping = facts.semantic.scoping();
    let root = scoping.root_scope_id();
    let mut recipes = HashMap::new();
    let definitions = recipe_definitions(facts, bindings);
    for (name, call, factory) in &definitions {
        if factory != "cva"
            || definitions
                .iter()
                .filter(|(other, ..)| other == name)
                .count()
                > 1
        {
            continue;
        }
        let (data, _, _) = argument_values(evaluator, call);
        let Ok([config]) = <[serde_json::Value; 1]>::try_from(data) else {
            continue;
        };
        if let Some(symbol) = scoping.get_binding(root, name.as_str().into()) {
            recipes.insert(
                symbol,
                Arc::new(Recipe {
                    config: Some(config),
                    config_recipe: None,
                    file_path: file.to_string(),
                    name: name.clone(),
                    dependencies: Vec::new(),
                }),
            );
        }
    }
    for recipe in imported {
        let Some(config) = &recipe.config else {
            continue;
        };
        if config.get("slots").is_some() {
            continue;
        }
        if let Some(symbol) = scoping.get_binding(root, recipe.local.as_str().into()) {
            recipes.insert(
                symbol,
                Arc::new(Recipe {
                    config: Some(config.clone()),
                    config_recipe: None,
                    file_path: recipe.file_path.clone(),
                    name: recipe.name.clone(),
                    dependencies: recipe.dependencies.clone(),
                }),
            );
        }
    }
    recipes
}

/// A component the fold can write out where it is used. See the module.
pub(super) struct Component {
    shape: Shape,
    tag: Tag,
    attributes: Vec<Attribute>,
    /// The element renders the `children` prop, as its children or somewhere in `template`.
    children: bool,
    /// What the element holds, where that is more than the `children` prop.
    template: Option<Vec<Node>>,
    /// A `forwardRef()` render function giving its element the ref an element is given.
    forwards_ref: bool,
    /// The element, in the module declaring the component.
    root: Span,
}

/// What a component's element holds, as it is declared.
enum Node {
    /// Text, or an element that reads nothing, as written.
    Text(String),
    /// An intrinsic element, which closes itself where it is written so.
    Element {
        tag: String,
        attributes: Vec<Attribute>,
        content: Vec<Node>,
        closes: bool,
    },
    /// The `children` prop.
    Children,
    /// A prop, rendered.
    Prop(String),
    /// A condition over props, rendered: `{isActive ? 'On' : 'Off'}`.
    Test(Test<String>),
}

/// What a written-out element holds, its props bound to what the element gives them.
enum Held {
    Text(String),
    Element {
        tag: String,
        attributes: Vec<(String, Flow)>,
        content: Vec<Held>,
        closes: bool,
    },
    Children,
    Prop(Flow),
}

/// What the component's element is given for its props, in place of each.
fn held(
    nodes: &[Node],
    bound: &dyn Fn(&str) -> Flow,
    sites: &[Site<'_>],
    naming: Naming<'_>,
) -> Option<Vec<Held>> {
    let mut out = Vec::new();
    for node in nodes {
        out.push(match node {
            Node::Text(text) => Held::Text(text.clone()),
            Node::Element {
                tag,
                attributes,
                content,
                closes,
            } => {
                let mut written: Vec<(String, Flow)> = Vec::new();
                for attribute in attributes {
                    let (name, flow) = match attribute {
                        Attribute::Value { name, value } => {
                            (name.clone(), flow_of(value, bound, sites, naming)?)
                        }
                        Attribute::Class { name, parts } => {
                            (name.clone(), Flow::Class(items(parts, bound, sites)?))
                        }
                        Attribute::Rest => return None,
                    };
                    written.retain(|(other, _)| *other != name);
                    written.push((name, flow));
                }
                Held::Element {
                    tag: tag.clone(),
                    attributes: written,
                    content: held(content, bound, sites, naming)?,
                    closes: *closes,
                }
            }
            Node::Children => match bound("children") {
                Flow::Children => Held::Children,
                // Rendered as nothing, as `undefined` is, between texts JSX keeps apart.
                Flow::Lit(Lit::Undefined) => Held::Prop(Flow::Lit(Lit::Null)),
                _ => return None,
            },
            Node::Prop(key) => Held::Prop(bound(key)),
            Node::Test(test) => {
                Held::Prop(flow_of(&Value::Test(test.clone()), bound, sites, naming)?)
            }
        });
    }
    Some(out)
}

/// What a value a component writes is, its props bound to what they are given. A function of the
/// module is named as `naming` says.
fn flow_of(
    value: &Value,
    bound: &dyn Fn(&str) -> Flow,
    sites: &[Site<'_>],
    naming: Naming<'_>,
) -> Option<Flow> {
    Some(match value {
        Value::Lit(value) => Flow::Lit(value.clone()),
        Value::Text(text) => Flow::Text(text.clone()),
        Value::Prop(key) => bound(key),
        Value::Test(test) => match substitute(test, bound, sites)?.simplified() {
            Test::Lit(value) => Flow::Lit(value),
            test => Flow::Test(test),
        },
        Value::Binding(binding) => match naming {
            Naming::Local => Flow::Binding(binding.clone()),
            // Not where the module already exports something by the name: what it is, the module
            // says, and a second export of it would not parse.
            Naming::Imported(module)
                if binding.exportable
                    && !module
                        .exports
                        .contains_key(&binding_export_name(&binding.name)) =>
            {
                Flow::Export {
                    file: module.file.clone(),
                    name: binding.name.clone(),
                }
            }
            Naming::Imported(_) | Naming::Refused => return None,
        },
    })
}

/// What the parts of a template write, before the element's own children and after them.
#[derive(Default)]
struct Parts {
    before: Vec<FoldTemplatePart>,
    after: Vec<FoldTemplatePart>,
    /// The element's own children are written: what follows goes after them.
    past: bool,
    /// What was written last is JSX text, which text written next to it would join.
    jsx_text: bool,
}

impl Parts {
    /// JSX text as the component writes it, kept apart by an empty expression from the element's
    /// children and from a text before it, which something between them rendering nothing left
    /// next to it: JSX trims each text on its own.
    fn jsx_text(&mut self, text: &str) {
        if self.jsx_text || (self.past && self.after.is_empty()) {
            self.text("{/**/}");
        }
        self.text(text);
        self.jsx_text = true;
    }

    /// Where the element's children go.
    fn children(&mut self) {
        if self.jsx_text {
            self.text("{/**/}");
        }
        self.past = true;
    }

    fn text(&mut self, text: &str) {
        self.jsx_text = false;
        let parts = if self.past {
            &mut self.after
        } else {
            &mut self.before
        };
        match parts.last_mut() {
            Some(FoldTemplatePart {
                text: Some(last), ..
            }) => last.push_str(text),
            _ => parts.push(FoldTemplatePart {
                text: Some(text.to_string()),
                class: None,
            }),
        }
    }

    fn class(&mut self, index: u32) {
        self.jsx_text = false;
        let parts = if self.past {
            &mut self.after
        } else {
            &mut self.before
        };
        parts.push(FoldTemplatePart {
            text: None,
            class: Some(index),
        });
    }
}

/// Whether the attributes give an element the ref `forwardRef()` is given.
fn forwards(attributes: &[Attribute]) -> bool {
    attributes.iter().any(|attribute| {
        matches!(attribute, Attribute::Value { name, value: Value::Prop(key) } if name == REF && key == REF)
    })
}

/// Whether an element of the template is given the ref `forwardRef()` is given.
fn forwarded(nodes: &[Node]) -> bool {
    nodes.iter().any(|node| match node {
        Node::Element {
            attributes,
            content,
            ..
        } => forwards(attributes) || forwarded(content),
        _ => false,
    })
}

/// What a component's parameter binds: the destructured names, by symbol, or the props object.
#[derive(Default)]
struct Props {
    keys: HashMap<SymbolId, String>,
    object: Option<SymbolId>,
    rest: Option<SymbolId>,
    /// The ref a `forwardRef()` render function is given, which reads as the prop `ref`.
    forwarded: Option<SymbolId>,
    /// `const [variants, rest] = recipe.splitVariantProps(props)` before the element.
    split: Option<Split>,
}

/// What `const [variants, rest] = recipe.splitVariantProps(props)` binds, where `recipe` is a
/// `cva()` recipe whose config the build knows, or a recipe of the config.
struct Split {
    /// The recipe, by its binding at module scope.
    recipe: SymbolId,
    /// What the recipe's variants are bound to, unless the pattern leaves them out.
    variants: Option<SymbolId>,
    /// The props but the variants, unless the pattern leaves them out.
    rest: Option<SymbolId>,
    keys: Vec<String>,
}

impl Props {
    /// The prop `expression` reads, if it is a read of one: `size`, or `props.size`.
    fn prop(&self, expression: &Expression<'_>, scoping: &Scoping) -> Option<String> {
        match unwrap(expression) {
            Expression::Identifier(identifier) => {
                let symbol = resolve(scoping, identifier)?;
                if self.forwarded == Some(symbol) {
                    return Some(REF.into());
                }
                self.keys.get(&symbol).cloned()
            }
            // React gives a ref to `forwardRef()`'s second parameter, never in props.
            Expression::StaticMemberExpression(member)
                if !member.optional && member.property.name != REF =>
            {
                let Expression::Identifier(object) = unwrap(&member.object) else {
                    return None;
                };
                (resolve(scoping, object)? == self.object?)
                    .then(|| member.property.name.to_string())
            }
            _ => None,
        }
    }
}

/// An exact style, with the modules it was read from besides the one declaring it.
type StyleRead = (Arc<ModuleStyle>, Arc<[String]>);

/// A component declared at module scope, by its name there.
pub(super) struct Declared {
    pub name: String,
    pub symbol: Option<SymbolId>,
    pub component: Arc<Component>,
}

/// Reads the components a module declares.
pub(super) struct Reader<'r, 'a, 'p, 's, 'e> {
    pub facts: &'r ModuleFacts<'a>,
    pub bindings: &'r HashMap<SymbolId, BambooBinding>,
    pub entrypoints: &'r FoldEntrypoints<'e>,
    pub evaluator: &'r mut FileEvaluator<'a, 'p, 's>,
    /// Module-scope style bindings: the call, its kind and its callee.
    pub styles: HashMap<SymbolId, (&'a CallExpression<'a>, String, String)>,
    /// Imported style bindings, with the modules each was read from.
    pub imported: HashMap<SymbolId, StyleRead>,
    pub evaluated: HashMap<SymbolId, Option<StyleRead>>,
    /// `cva()` recipes bound at module scope. See `recipe_bindings`.
    pub recipes: HashMap<SymbolId, Arc<Recipe>>,
    /// Recipes of the config a class calls, by name, each read once.
    pub config_recipes: HashMap<String, Arc<Recipe>>,
}

impl<'a> Reader<'_, 'a, '_, '_, '_> {
    pub(super) fn components(&mut self) -> Vec<Declared> {
        let program = self.facts.program;
        let mut declared = Vec::new();
        for statement in &program.body {
            match statement {
                Statement::VariableDeclaration(declaration) => {
                    self.constants(declaration, &mut declared);
                }
                Statement::FunctionDeclaration(function) => {
                    self.declaration(function, &mut declared);
                }
                Statement::ExportDeclaration(export) => match &export.declaration {
                    Declaration::VariableDeclaration(declaration) => {
                        self.constants(declaration, &mut declared);
                    }
                    Declaration::FunctionDeclaration(function) => {
                        self.declaration(function, &mut declared);
                    }
                    _ => {}
                },
                Statement::ExportDefaultDeclaration(export) => match &export.declaration {
                    ExportDefaultDeclarationKind::FunctionDeclaration(function) => {
                        if function.id.is_some() {
                            self.declaration(function, &mut declared);
                        } else if let Some(component) = self.function(function, false) {
                            declared.push(Declared {
                                name: DEFAULT.into(),
                                symbol: None,
                                component: Arc::new(component),
                            });
                        }
                    }
                    kind => {
                        if let Some(expression) = kind.as_expression()
                            && let Some(component) = self.expression(expression, &declared)
                        {
                            declared.push(Declared {
                                name: DEFAULT.into(),
                                symbol: None,
                                component,
                            });
                        }
                    }
                },
                _ => {}
            }
        }
        declared
    }

    fn constants(&mut self, declaration: &'a VariableDeclaration<'a>, out: &mut Vec<Declared>) {
        if declaration.kind != VariableDeclarationKind::Const || declaration.declare {
            return;
        }
        for declarator in &declaration.declarations {
            let BindingPattern::BindingIdentifier(id) = &declarator.id else {
                continue;
            };
            let (Some(init), Some(symbol)) = (&declarator.init, id.symbol_id.get()) else {
                continue;
            };
            if !component_name(&id.name) || !self.unwritten(symbol) {
                continue;
            }
            if let Some(component) = self.expression(init, out) {
                out.push(Declared {
                    name: id.name.to_string(),
                    symbol: Some(symbol),
                    component,
                });
            }
        }
    }

    fn declaration(&mut self, function: &'a Function<'a>, out: &mut Vec<Declared>) {
        let Some(id) = &function.id else { return };
        let Some(symbol) = id.symbol_id.get() else {
            return;
        };
        if !component_name(&id.name) || !self.unwritten(symbol) {
            return;
        }
        if let Some(component) = self.function(function, false) {
            out.push(Declared {
                name: id.name.to_string(),
                symbol: Some(symbol),
                component: Arc::new(component),
            });
        }
    }

    /// Nothing writes the binding after its declaration, nor gives the component the
    /// `defaultProps` an element would be rendered with.
    fn unwritten(&self, symbol: SymbolId) -> bool {
        let semantic = self.facts.semantic;
        let scoping = semantic.scoping();
        !scoping.symbol_is_mutated(symbol)
            && !scoping.get_resolved_references(symbol).any(|reference| {
                matches!(
                    semantic.nodes().parent_kind(reference.node_id()),
                    AstKind::StaticMemberExpression(member) if member.property.name == "defaultProps"
                )
            })
    }

    /// A function the module declares at its top, named alone: a function declaration, or a `const`
    /// bound to a function, neither ever written again. See `Binding`.
    fn binding(&self, expression: &Expression<'_>) -> Option<Binding> {
        let Expression::Identifier(identifier) = unwrap(expression) else {
            return None;
        };
        let semantic = self.facts.semantic;
        let scoping = semantic.scoping();
        let symbol = resolve(scoping, identifier)?;
        if scoping.symbol_scope_id(symbol) != scoping.root_scope_id() || !self.unwritten(symbol) {
            return None;
        }
        let from = match semantic.nodes().kind(scoping.symbol_declaration(symbol)) {
            AstKind::Function(function) if function.is_declaration() => 0,
            AstKind::VariableDeclarator(declarator)
                if scoping.symbol_flags(symbol).is_const_variable()
                    && declarator.init.as_ref().is_some_and(|init| {
                        matches!(
                            unwrap(init),
                            Expression::ArrowFunctionExpression(_)
                                | Expression::FunctionExpression(_)
                        )
                    }) =>
            {
                declarator.span.end
            }
            _ => return None,
        };
        Some(Binding {
            name: identifier.name.to_string(),
            symbol,
            from,
            exportable: declared_function(semantic, symbol),
        })
    }

    /// A component an expression declares: a function, or React's `memo()` of one, which renders
    /// what it does, or `forwardRef()` of one. `declared` are the module's components so far.
    fn expression(
        &mut self,
        expression: &'a Expression<'a>,
        declared: &[Declared],
    ) -> Option<Arc<Component>> {
        match unwrap(expression) {
            Expression::ArrowFunctionExpression(arrow) => self.arrow(arrow, false).map(Arc::new),
            Expression::FunctionExpression(function) => {
                self.function(function, false).map(Arc::new)
            }
            Expression::CallExpression(call) => {
                let wrapper = self.react_wrapper(call)?;
                // A second argument of `memo()` decides when it renders again.
                let [argument] = call.arguments.as_slice() else {
                    return None;
                };
                let argument = unwrap(argument.as_expression()?);
                match (wrapper, argument) {
                    ("forwardRef", Expression::ArrowFunctionExpression(arrow)) => {
                        self.arrow(arrow, true).map(Arc::new)
                    }
                    ("forwardRef", Expression::FunctionExpression(function)) => {
                        self.function(function, true).map(Arc::new)
                    }
                    ("forwardRef", _) => None,
                    (_, Expression::Identifier(identifier)) => {
                        let symbol = resolve(self.facts.semantic.scoping(), identifier)?;
                        declared
                            .iter()
                            .find(|component| component.symbol == Some(symbol))
                            .map(|component| component.component.clone())
                    }
                    _ => self.expression(argument, declared),
                }
            }
            _ => None,
        }
    }

    /// `memo` or `forwardRef`, where `call` calls React's: imported by name, or a member of its
    /// default or namespace import.
    fn react_wrapper(&self, call: &CallExpression<'_>) -> Option<&'static str> {
        let scoping = self.facts.semantic.scoping();
        let (symbol, member) = match unwrap(&call.callee) {
            Expression::Identifier(identifier) => (resolve(scoping, identifier)?, None),
            Expression::StaticMemberExpression(member) if !member.optional => {
                let Expression::Identifier(object) = unwrap(&member.object) else {
                    return None;
                };
                (
                    resolve(scoping, object)?,
                    Some(member.property.name.as_str()),
                )
            }
            _ => return None,
        };
        let imported = self.facts.program.body.iter().find_map(|statement| {
            let Statement::ImportDeclaration(declaration) = statement else {
                return None;
            };
            if declaration.import_kind.is_type() || declaration.source.value != "react" {
                return None;
            }
            declaration
                .specifiers
                .iter()
                .flatten()
                .find_map(|specifier| match specifier {
                    ImportDeclarationSpecifier::ImportSpecifier(named)
                        if !named.import_kind.is_type()
                            && named.local.symbol_id.get() == Some(symbol) =>
                    {
                        Some(member.is_none().then(|| named.imported.name().to_string()))
                    }
                    ImportDeclarationSpecifier::ImportDefaultSpecifier(default)
                        if default.local.symbol_id.get() == Some(symbol) =>
                    {
                        Some(member.map(str::to_string))
                    }
                    ImportDeclarationSpecifier::ImportNamespaceSpecifier(namespace)
                        if namespace.local.symbol_id.get() == Some(symbol) =>
                    {
                        Some(member.map(str::to_string))
                    }
                    _ => None,
                })
        })??;
        match imported.as_str() {
            "memo" => Some("memo"),
            "forwardRef" => Some("forwardRef"),
            _ => None,
        }
    }

    fn arrow(
        &mut self,
        arrow: &'a ArrowFunctionExpression<'a>,
        forward_ref: bool,
    ) -> Option<Component> {
        if arrow.r#async {
            return None;
        }
        let (split, root) = match &arrow.body {
            ArrowFunctionBody::FunctionBody(body) => returned(body)?,
            body => (None, element_of(body.as_expression()?)?),
        };
        self.template(&arrow.params, split, root, forward_ref)
    }

    fn function(&mut self, function: &'a Function<'a>, forward_ref: bool) -> Option<Component> {
        if function.r#async || function.generator || function.this_param.is_some() {
            return None;
        }
        let (split, root) = returned(function.body.as_ref()?)?;
        self.template(&function.params, split, root, forward_ref)
    }

    /// The component a function of `params` returning `root` is: one of its props, or, `forward_ref`,
    /// of its props and the ref it is given. `split` is the one statement it runs before.
    fn template(
        &mut self,
        params: &'a FormalParameters<'a>,
        split: Option<&'a VariableDeclaration<'a>>,
        root: &'a JSXElement<'a>,
        forward_ref: bool,
    ) -> Option<Component> {
        let scoping = self.facts.semantic.scoping();
        if params.rest.is_some() || params.items.len() > if forward_ref { 2 } else { 1 } {
            return None;
        }
        let mut props = Props::default();
        if let Some(parameter) = params.items.get(1) {
            let BindingPattern::BindingIdentifier(id) = &parameter.pattern else {
                return None;
            };
            if parameter.initializer.is_some() || !parameter.decorators.is_empty() {
                return None;
            }
            props.forwarded = Some(id.symbol_id.get()?);
        }
        let shape = match params.items.first() {
            None => Shape::None,
            Some(parameter) => {
                if parameter.initializer.is_some() || !parameter.decorators.is_empty() {
                    return None;
                }
                match &parameter.pattern {
                    BindingPattern::BindingIdentifier(id) => {
                        props.object = Some(id.symbol_id.get()?);
                        Shape::Object
                    }
                    BindingPattern::ObjectPattern(pattern) => {
                        let mut keys = Vec::new();
                        for property in &pattern.properties {
                            if property.computed {
                                return None;
                            }
                            let key = property.key.static_name()?.into_owned();
                            if forward_ref && key == REF {
                                return None;
                            }
                            let (id, default) = match &property.value {
                                BindingPattern::BindingIdentifier(id) => (id, None),
                                BindingPattern::AssignmentPattern(assignment) => {
                                    let BindingPattern::BindingIdentifier(id) = &assignment.left
                                    else {
                                        return None;
                                    };
                                    let default = literal_of(&assignment.right, scoping)?;
                                    (id, (default != Lit::Undefined).then_some(default))
                                }
                                _ => return None,
                            };
                            props.keys.insert(id.symbol_id.get()?, key.clone());
                            keys.push((key, default));
                        }
                        if let Some(rest) = &pattern.rest {
                            let BindingPattern::BindingIdentifier(id) = &rest.argument else {
                                return None;
                            };
                            props.rest = Some(id.symbol_id.get()?);
                        }
                        Shape::Destructured {
                            keys,
                            rest: pattern.rest.is_some(),
                        }
                    }
                    _ => return None,
                }
            }
        };
        let shape = match split {
            None => shape,
            Some(declaration) => {
                let split = self.split(declaration, &props)?;
                let keys = split.keys.clone();
                props.rest = split.rest;
                props.split = Some(split);
                Shape::Split { keys }
            }
        };
        let opening = &root.opening_element;
        if opening.type_arguments.is_some() {
            return None;
        }
        let tag = match &opening.name {
            JSXElementName::Identifier(identifier) => Tag::Intrinsic(identifier.name.to_string()),
            JSXElementName::IdentifierReference(reference) => {
                // A binding of the module: one bound in the function is the caller's to choose.
                let symbol = resolve(scoping, reference)?;
                if scoping.symbol_scope_id(symbol) != scoping.root_scope_id() {
                    return None;
                }
                Tag::Named(reference.name.to_string())
            }
            _ => return None,
        };
        let mut attributes = Vec::new();
        for item in &opening.attributes {
            attributes.push(self.attribute(item, &props)?);
        }
        let (children, template) = match children_of(root, &props, scoping) {
            Some(children) => (children, None),
            // What a component writes around its children, it writes into an intrinsic element:
            // one it gives another component is that component's to place.
            None if matches!(tag, Tag::Named(_)) => return None,
            None => {
                let mut children = false;
                let nodes = self.nodes(root, &props, &mut children)?;
                (children, Some(nodes))
            }
        };
        let forwards_ref = forwards(&attributes) || template.as_deref().is_some_and(forwarded);
        Some(Component {
            shape,
            tag,
            attributes,
            children,
            template,
            forwards_ref,
            root: root.span,
        })
    }

    /// `const [variants, rest] = recipe.splitVariantProps(props)`, splitting the props object by a
    /// `cva()` recipe bound at module scope, here or imported, or by a recipe of the config. What it
    /// binds is read as nothing else reads it: `rest` only spread on the element, and `variants`
    /// only as the selection of the recipe that split them. See `picks`.
    fn split(&self, declaration: &VariableDeclaration<'_>, props: &Props) -> Option<Split> {
        let scoping = self.facts.semantic.scoping();
        if declaration.kind != VariableDeclarationKind::Const || declaration.declare {
            return None;
        }
        let [declarator] = declaration.declarations.as_slice() else {
            return None;
        };
        let BindingPattern::ArrayPattern(pattern) = &declarator.id else {
            return None;
        };
        if pattern.rest.is_some() || pattern.elements.len() > 2 {
            return None;
        }
        let mut bound = [None, None];
        for (slot, element) in bound.iter_mut().zip(&pattern.elements) {
            match element {
                None => {}
                Some(BindingPattern::BindingIdentifier(id)) => *slot = Some(id.symbol_id.get()?),
                Some(_) => return None,
            }
        }
        let Expression::CallExpression(call) = unwrap(declarator.init.as_ref()?) else {
            return None;
        };
        let Expression::StaticMemberExpression(member) = unwrap(&call.callee) else {
            return None;
        };
        if call.optional || member.optional || member.property.name != "splitVariantProps" {
            return None;
        }
        let [argument] = call.arguments.as_slice() else {
            return None;
        };
        let Expression::Identifier(argument) = unwrap(argument.as_expression()?) else {
            return None;
        };
        if resolve(scoping, argument)? != props.object? {
            return None;
        }
        let Expression::Identifier(object) = unwrap(&member.object) else {
            return None;
        };
        let recipe = resolve(scoping, object)?;
        let keys = match self.recipes.get(&recipe) {
            Some(declared) => declared.variant_keys()?,
            // A recipe of the config, by the name the config gives it.
            None => {
                let (kind, name, property) =
                    classify_callee(&member.object, scoping, self.bindings, self.entrypoints)?;
                if kind != "recipe" || property.is_some() {
                    return None;
                }
                self.entrypoints.recipe_variants.get(&name)?.clone()
            }
        };
        let [variants, rest] = bound;
        Some(Split {
            recipe,
            variants,
            rest,
            keys,
        })
    }

    /// What `element` holds, where it holds more than the `children` prop: text, the `children`
    /// prop at most once, props, and intrinsic elements whose attributes are literals, props and
    /// classes. `children` notes the `children` prop.
    fn nodes(
        &mut self,
        element: &'a JSXElement<'a>,
        props: &Props,
        children: &mut bool,
    ) -> Option<Vec<Node>> {
        let scoping = self.facts.semantic.scoping();
        let source = self.facts.source;
        let mut nodes = Vec::new();
        for child in &element.children {
            match child {
                JSXChild::Text(text) if blank(&text.value) => {}
                JSXChild::Text(text) => {
                    nodes.push(Node::Text(text.span.source_text(source).into()))
                }
                JSXChild::ExpressionContainer(container) => {
                    // `{/* … */}` renders nothing.
                    let Some(expression) = container.expression.as_expression() else {
                        continue;
                    };
                    match test_of(expression, props, scoping)? {
                        Test::Leaf(key) if key == REF => return None,
                        // Twice, which writing it out would copy.
                        Test::Leaf(key)
                            if key == "children" && std::mem::replace(children, true) =>
                        {
                            return None;
                        }
                        Test::Leaf(key) if key == "children" => nodes.push(Node::Children),
                        Test::Leaf(key) => nodes.push(Node::Prop(key)),
                        test => nodes.push(Node::Test(test)),
                    }
                }
                JSXChild::Element(nested) => {
                    let opening = &nested.opening_element;
                    let JSXElementName::Identifier(tag) = &opening.name else {
                        return None;
                    };
                    if opening.type_arguments.is_some() {
                        return None;
                    }
                    let mut attributes = Vec::new();
                    for item in &opening.attributes {
                        match self.attribute(item, props)? {
                            Attribute::Rest => return None,
                            attribute => attributes.push(attribute),
                        }
                    }
                    let content = self.nodes(nested, props, children)?;
                    nodes.push(Node::Element {
                        tag: tag.name.to_string(),
                        attributes,
                        content,
                        closes: nested.closing_element.is_none(),
                    });
                }
                _ => return None,
            }
        }
        Some(nodes)
    }

    fn attribute(&mut self, item: &'a JSXAttributeItem<'a>, props: &Props) -> Option<Attribute> {
        let scoping = self.facts.semantic.scoping();
        let attribute = match item {
            JSXAttributeItem::SpreadAttribute(spread) => {
                let Expression::Identifier(identifier) = unwrap(&spread.argument) else {
                    return None;
                };
                return (resolve(scoping, identifier)? == props.rest?).then_some(Attribute::Rest);
            }
            JSXAttributeItem::Attribute(attribute) => attribute,
        };
        let JSXAttributeName::Identifier(name) = &attribute.name else {
            return None;
        };
        let name = name.name.to_string();
        if name == REF {
            // Only the ref a `forwardRef()` render function is given, given on.
            let Some(JSXAttributeValue::ExpressionContainer(container)) = &attribute.value else {
                return None;
            };
            let Expression::Identifier(identifier) = unwrap(container.expression.as_expression()?)
            else {
                return None;
            };
            return (resolve(scoping, identifier)? == props.forwarded?).then(|| Attribute::Value {
                name,
                value: Value::Prop(REF.into()),
            });
        }
        if matches!(name.as_str(), "key" | "children") {
            return None;
        }
        let value = match &attribute.value {
            None => Value::Lit(Lit::Bool(true)),
            Some(JSXAttributeValue::StringLiteral(literal)) => {
                if literal.value.contains('&') || literal.lone_surrogates {
                    Value::Text(literal.span.source_text(self.facts.source).to_string())
                } else {
                    Value::Lit(Lit::Str(literal.value.to_string()))
                }
            }
            Some(JSXAttributeValue::ExpressionContainer(container)) => {
                let expression = container.expression.as_expression()?;
                if let Some(key) = props.prop(expression, scoping) {
                    Value::Prop(key)
                } else if let Some(value) = literal_of(expression, scoping) {
                    Value::Lit(value)
                } else if matches!(name.as_str(), "className" | "class") {
                    let parts = self.class(expression, props)?;
                    return Some(Attribute::Class { name, parts });
                } else if let Some(binding) = self.binding(expression) {
                    Value::Binding(binding)
                } else {
                    Value::Test(test_of(expression, props, scoping)?)
                }
            }
            Some(_) => return None,
        };
        Some(Attribute::Value { name, value })
    }

    /// A class, as the arguments of the `cx()` composing it, or as the one argument it is.
    fn class(&mut self, expression: &'a Expression<'a>, props: &Props) -> Option<Vec<Part>> {
        match unwrap(expression) {
            Expression::CallExpression(call) if self.composes(call) => self.arguments(call, props),
            _ => self.part(expression, props),
        }
    }

    fn arguments(&mut self, call: &'a CallExpression<'a>, props: &Props) -> Option<Vec<Part>> {
        let mut parts = Vec::new();
        for argument in &call.arguments {
            parts.extend(self.part(argument.as_expression()?, props)?);
        }
        Some(parts)
    }

    /// `cx(…)`, through an import of the css entrypoint.
    fn composes(&self, call: &CallExpression<'_>) -> bool {
        let scoping = self.facts.semantic.scoping();
        !is_raw_callee(&call.callee)
            && classify_callee(&call.callee, scoping, self.bindings, self.entrypoints)
                .is_some_and(|(kind, _, property)| kind == "cx" && property.is_none())
    }

    fn part(&mut self, expression: &'a Expression<'a>, props: &Props) -> Option<Vec<Part>> {
        let scoping = self.facts.semantic.scoping();
        if let Some(key) = props.prop(expression, scoping) {
            return Some(vec![Part::Prop(key)]);
        }
        if let Some(value) = literal_of(expression, scoping) {
            // `cx` takes a string and skips everything else.
            return Some(match value {
                Lit::Str(value) if !value.is_empty() => vec![Part::Literal(value)],
                _ => Vec::new(),
            });
        }
        match unwrap(expression) {
            Expression::Identifier(identifier) => {
                let (style, read) = self.style(resolve(scoping, identifier)?)?;
                Some(vec![Part::Style(style, read)])
            }
            Expression::LogicalExpression(logical) if logical.operator == LogicalOperator::And => {
                let test = test_of(&logical.left, props, scoping)?;
                Some(vec![Part::When(test, self.part(&logical.right, props)?)])
            }
            Expression::ConditionalExpression(conditional) => {
                let test = test_of(&conditional.test, props, scoping)?;
                Some(vec![Part::Choose(
                    test,
                    self.part(&conditional.consequent, props)?,
                    self.part(&conditional.alternate, props)?,
                )])
            }
            Expression::ArrayExpression(array) => {
                let mut parts = Vec::new();
                for element in &array.elements {
                    if element.is_elision() {
                        continue;
                    }
                    parts.extend(self.part(element.as_expression()?, props)?);
                }
                Some(parts)
            }
            Expression::CallExpression(call) if self.composes(call) => self.arguments(call, props),
            Expression::CallExpression(call) => {
                if is_raw_callee(&call.callee) {
                    return None;
                }
                if let Some(recipe) = self.inline_recipe(call) {
                    return Some(vec![Part::Recipe(recipe, picks(call, props, scoping)?)]);
                }
                let (kind, callee, property) =
                    classify_callee(&call.callee, scoping, self.bindings, self.entrypoints)?;
                if property.is_some() {
                    return None;
                }
                if kind == "recipe" {
                    let recipe = self.config_recipe(callee);
                    return Some(vec![Part::Recipe(recipe, picks(call, props, scoping)?)]);
                }
                if !((kind == "css" && callee == "css") || kind == "pattern") {
                    return None;
                }
                let style = self.evaluate(call, kind, callee)?;
                Some(vec![Part::Style(style, Arc::from(Vec::new()))])
            }
            _ => None,
        }
    }

    /// The `cva()` recipe `call` calls, bound at module scope, here or imported.
    fn inline_recipe(&self, call: &CallExpression<'_>) -> Option<Arc<Recipe>> {
        let Expression::Identifier(identifier) = unwrap(&call.callee) else {
            return None;
        };
        let symbol = resolve(self.facts.semantic.scoping(), identifier)?;
        self.recipes.get(&symbol).cloned()
    }

    /// The recipe of the config named `name`, one for the module however many calls name it.
    fn config_recipe(&mut self, name: String) -> Arc<Recipe> {
        self.config_recipes
            .entry(name.clone())
            .or_insert_with(|| {
                Arc::new(Recipe {
                    config: None,
                    config_recipe: Some(name.clone()),
                    file_path: String::new(),
                    name,
                    dependencies: Vec::new(),
                })
            })
            .clone()
    }

    /// The style a module-scope binding holds, here or imported, where the build knows it exactly.
    fn style(&mut self, symbol: SymbolId) -> Option<StyleRead> {
        if let Some(found) = self.evaluated.get(&symbol) {
            return found.clone();
        }
        let found = match self.styles.get(&symbol).cloned() {
            Some((call, kind, callee)) => self
                .evaluate(call, kind, callee)
                .map(|style| (style, Arc::from(Vec::new()))),
            None => self.imported.get(&symbol).cloned(),
        };
        self.evaluated.insert(symbol, found.clone());
        found
    }

    /// A style call, judged as the module's own fold judges it: every argument exact, and a
    /// nullish one only where `css()` drops it.
    fn evaluate(
        &mut self,
        call: &'a CallExpression<'a>,
        kind: String,
        callee: String,
    ) -> Option<Arc<ModuleStyle>> {
        let (data, _, _) = argument_values(self.evaluator, call);
        let drops_nullish = kind == "css" && call.arguments.len() == 1;
        let exact = call.arguments.iter().all(|argument| {
            argument.as_expression().is_some_and(|expression| {
                Exactness {
                    evaluator: &mut *self.evaluator,
                    drops_nullish,
                }
                .check(expression)
            })
        });
        exact.then(|| Arc::new(ModuleStyle { kind, callee, data }))
    }
}

/// A module the project holds, where `target` names one: by its path, or, reached through a package
/// manager's link in `node_modules`, where the link leads, as a workspace package is. A package
/// installed there is its own to render, and reading its components would parse its build.
fn own_module(project: &ProjectEvaluator<'_>, target: String) -> Option<String> {
    if !normalize_path(&target).contains("/node_modules/") {
        return Some(target);
    }
    project
        .real_path(&target)
        .filter(|real| !real.contains("/node_modules/"))
}

/// React and Solid read a capitalized name as a component; anything else is an intrinsic tag.
fn component_name(name: &str) -> bool {
    name.starts_with(|first: char| !first.is_ascii_lowercase())
}

/// The variants a recipe call selects, each by a literal or a prop, `{ tone, size: 'sm' }`, the
/// last of a key the one it selects; `None` where it selects by anything else.
fn picks(
    call: &CallExpression<'_>,
    props: &Props,
    scoping: &Scoping,
) -> Option<Vec<(String, Pick)>> {
    let mut picks: Vec<(String, Pick)> = Vec::new();
    match call.arguments.as_slice() {
        [] => {}
        [argument] => {
            let argument = unwrap(argument.as_expression()?);
            // The variants `recipe.splitVariantProps(props)` split off, given to that recipe: each
            // of its variants, as the props hold it.
            if let Expression::Identifier(identifier) = argument {
                let split = props.split.as_ref()?;
                let Expression::Identifier(callee) = unwrap(&call.callee) else {
                    return None;
                };
                if split.variants.is_none()
                    || resolve(scoping, identifier) != split.variants
                    || resolve(scoping, callee) != Some(split.recipe)
                {
                    return None;
                }
                return Some(
                    split
                        .keys
                        .iter()
                        .map(|key| (key.clone(), Pick::Prop(key.clone())))
                        .collect(),
                );
            }
            let Expression::ObjectExpression(object) = argument else {
                return None;
            };
            for property in &object.properties {
                let ObjectPropertyKind::ObjectProperty(property) = property else {
                    return None;
                };
                if property.computed || property.method || property.kind != PropertyKind::Init {
                    return None;
                }
                let key = property.key.static_name()?.into_owned();
                let pick = match props.prop(&property.value, scoping) {
                    Some(prop) => Pick::Prop(prop),
                    None => Pick::Lit(literal_of(&property.value, scoping)?),
                };
                picks.retain(|(other, _)| *other != key);
                picks.push((key, pick));
            }
        }
        _ => return None,
    }
    Some(picks)
}

/// The element `body` returns, and the declaration it makes before, which may only be a split of
/// its props. See `Reader::split`.
fn returned<'a>(
    body: &'a FunctionBody<'a>,
) -> Option<(Option<&'a VariableDeclaration<'a>>, &'a JSXElement<'a>)> {
    if !body.directives.is_empty() {
        return None;
    }
    let (split, statement) = match body.statements.as_slice() {
        [Statement::ReturnStatement(statement)] => (None, statement),
        [
            Statement::VariableDeclaration(declaration),
            Statement::ReturnStatement(statement),
        ] => (Some(&**declaration), statement),
        _ => return None,
    };
    Some((split, element_of(statement.argument.as_ref()?)?))
}

fn element_of<'a>(expression: &'a Expression<'a>) -> Option<&'a JSXElement<'a>> {
    match unwrap(expression) {
        Expression::JSXElement(element) => Some(element),
        _ => None,
    }
}

/// Text JSX drops: whitespace holding a line break.
fn blank(text: &str) -> bool {
    text.contains('\n') && text.chars().all(char::is_whitespace)
}

/// Whether the element renders the `children` prop, its only child; `None` where it renders
/// anything else.
fn children_of(root: &JSXElement<'_>, props: &Props, scoping: &Scoping) -> Option<bool> {
    let mut renders = false;
    for child in &root.children {
        match child {
            JSXChild::Text(text) if blank(&text.value) => {}
            JSXChild::ExpressionContainer(container) => {
                // `{/* … */}` renders nothing.
                let Some(expression) = container.expression.as_expression() else {
                    continue;
                };
                if renders || props.prop(expression, scoping).as_deref() != Some("children") {
                    return None;
                }
                renders = true;
            }
            _ => return None,
        }
    }
    Some(renders)
}

fn test_of(expression: &Expression<'_>, props: &Props, scoping: &Scoping) -> Option<Test<String>> {
    if let Some(key) = props.prop(expression, scoping) {
        return Some(Test::Leaf(key));
    }
    if let Some(value) = literal_of(expression, scoping) {
        return Some(Test::Lit(value));
    }
    let test = |expression| test_of(expression, props, scoping).map(Box::new);
    Some(match unwrap(expression) {
        Expression::UnaryExpression(unary) if unary.operator == UnaryOperator::LogicalNot => {
            Test::Not(test(&unary.argument)?)
        }
        Expression::BinaryExpression(binary)
            if matches!(
                binary.operator,
                BinaryOperator::StrictEquality | BinaryOperator::StrictInequality
            ) =>
        {
            Test::Equal(
                test(&binary.left)?,
                test(&binary.right)?,
                binary.operator == BinaryOperator::StrictInequality,
            )
        }
        Expression::LogicalExpression(logical) => Test::Logical(
            logical.operator,
            test(&logical.left)?,
            test(&logical.right)?,
        ),
        Expression::ConditionalExpression(conditional) => Test::Choice(
            test(&conditional.test)?,
            test(&conditional.consequent)?,
            test(&conditional.alternate)?,
        ),
        _ => return None,
    })
}

/// A module's components, and how its names reach other modules.
pub(super) struct Module {
    /// As the project resolves from it.
    file: String,
    components: HashMap<String, Arc<Component>>,
    /// Local name → specifier and the name imported, `default` for a default import.
    imports: HashMap<String, (String, String)>,
    /// Export name → the local name it exports.
    exports: HashMap<String, String>,
    /// Export name → specifier and the name there, for `export { a as b } from`.
    forwarded: HashMap<String, (String, String)>,
    stars: Vec<String>,
    /// Modules the components' styles were read from.
    reads: Vec<String>,
    /// The module whose elements are written out, where a component it does not write out can
    /// still be named.
    consumer: bool,
    /// A module importing one of its functions finds it exported for that, where the build lets it.
    /// See `exports_functions`.
    exports_functions: bool,
}

/// Import and export names of `program`, as `Module` holds them.
type Table = (
    HashMap<String, (String, String)>,
    HashMap<String, String>,
    HashMap<String, (String, String)>,
    Vec<String>,
);

fn table(program: &Program<'_>) -> Table {
    let mut imports = HashMap::new();
    let mut exports = HashMap::new();
    let mut forwarded = HashMap::new();
    let mut stars = Vec::new();
    for statement in &program.body {
        match statement {
            Statement::ImportDeclaration(declaration) if !declaration.import_kind.is_type() => {
                let source = declaration.source.value.to_string();
                for specifier in declaration.specifiers.iter().flatten() {
                    match specifier {
                        ImportDeclarationSpecifier::ImportSpecifier(named)
                            if !named.import_kind.is_type() =>
                        {
                            imports.insert(
                                named.local.name.to_string(),
                                (source.clone(), named.imported.name().to_string()),
                            );
                        }
                        ImportDeclarationSpecifier::ImportDefaultSpecifier(default) => {
                            imports.insert(
                                default.local.name.to_string(),
                                (source.clone(), "default".into()),
                            );
                        }
                        _ => {}
                    }
                }
            }
            Statement::ExportDeclaration(export)
                if !crate::evaluator::erased(&export.declaration) =>
            {
                match &export.declaration {
                    Declaration::VariableDeclaration(declaration) => {
                        for declarator in &declaration.declarations {
                            for id in declarator.id.get_binding_identifiers() {
                                exports.insert(id.name.to_string(), id.name.to_string());
                            }
                        }
                    }
                    Declaration::FunctionDeclaration(function) => {
                        if let Some(id) = &function.id {
                            exports.insert(id.name.to_string(), id.name.to_string());
                        }
                    }
                    Declaration::ClassDeclaration(class) => {
                        if let Some(id) = &class.id {
                            exports.insert(id.name.to_string(), id.name.to_string());
                        }
                    }
                    _ => {}
                }
            }
            Statement::ExportNamedDeclaration(export) if !export.export_kind.is_type() => {
                for specifier in &export.specifiers {
                    if !specifier.export_kind.is_type() {
                        exports.insert(
                            module_export_name(&specifier.exported),
                            module_export_name(&specifier.local),
                        );
                    }
                }
            }
            Statement::ExportFromDeclaration(export) if !export.export_kind.is_type() => {
                for specifier in &export.specifiers {
                    if !specifier.export_kind.is_type() {
                        forwarded.insert(
                            module_export_name(&specifier.exported),
                            (
                                export.source.value.to_string(),
                                module_export_name(&specifier.local),
                            ),
                        );
                    }
                }
            }
            Statement::ExportAllDeclaration(export)
                if export.exported.is_none() && !export.export_kind.is_type() =>
            {
                stars.push(export.source.value.to_string());
            }
            Statement::ExportAllDeclaration(export) if !export.export_kind.is_type() => {
                // `export * as ns`: a name, but no component.
                if let Some(exported) = &export.exported {
                    exports.insert(module_export_name(exported), String::new());
                }
            }
            Statement::ExportDefaultDeclaration(export) => {
                let local = match &export.declaration {
                    ExportDefaultDeclarationKind::FunctionDeclaration(function) => function
                        .id
                        .as_ref()
                        .map_or_else(|| DEFAULT.to_string(), |id| id.name.to_string()),
                    ExportDefaultDeclarationKind::ClassDeclaration(class) => class
                        .id
                        .as_ref()
                        .map_or_else(|| DEFAULT.to_string(), |id| id.name.to_string()),
                    kind => match kind.as_expression().map(unwrap) {
                        Some(Expression::Identifier(identifier)) => identifier.name.to_string(),
                        _ => DEFAULT.to_string(),
                    },
                };
                exports.insert("default".into(), local);
            }
            _ => {}
        }
    }
    (imports, exports, forwarded, stars)
}

/// One module's components, keyed by project fingerprint and path, with the files they read.
type ModuleEntry = (Option<Arc<Module>>, Vec<(String, Option<u64>)>);
static MODULE_COMPONENTS_CACHE: SharedCache<(u64, u64, String), ModuleEntry> = SharedCache::new();

pub(super) fn poison_caches() {
    MODULE_COMPONENTS_CACHE.poison();
}

pub(super) fn cache_hits() -> u64 {
    MODULE_COMPONENTS_CACHE.hits()
}

fn module(
    project: &ProjectEvaluator<'_>,
    file: &str,
    entrypoints: &FoldEntrypoints<'_>,
    memo: &mut HashMap<String, Option<Arc<Module>>>,
) -> Option<Arc<Module>> {
    let key = normalize_path(file);
    if let Some(found) = memo.get(&key) {
        return found.clone();
    }
    // Across native calls: every module importing a component reads its module, and the module
    // the component renders, again.
    let global = (
        project.fingerprint(),
        entrypoints.variants_hash,
        key.clone(),
    );
    if let Some((found, witnesses)) = MODULE_COMPONENTS_CACHE.get(&global)
        && project.witnesses_hold(&witnesses)
    {
        project.rewitness(&witnesses);
        memo.insert(key, found.clone());
        return found;
    }
    let (found, witnesses) =
        project.witnessed(|| module_uncached(project, file, entrypoints).map(Arc::new));
    MODULE_COMPONENTS_CACHE.insert(global, (found.clone(), witnesses));
    memo.insert(key, found.clone());
    found
}

fn module_uncached(
    project: &ProjectEvaluator<'_>,
    file: &str,
    entrypoints: &FoldEntrypoints<'_>,
) -> Option<Module> {
    let text = project.module_text(file)?;
    let allocator = Allocator::default();
    let parsed = crate::evaluator::parse_source(&allocator, &text, file);
    if parsed.panicked || !parsed.diagnostics.is_empty() {
        return None;
    }
    let semantic = SemanticBuilder::new_compiler()
        .with_build_nodes(true)
        .build(&parsed.program)
        .semantic;
    let facts = ModuleFacts {
        source: &text,
        semantic: &semantic,
        program: &parsed.program,
    };
    let (imports, exports, forwarded, stars) = table(&parsed.program);
    let bindings = collect_bamboo_bindings(&parsed.program, entrypoints);
    let (components, reads) = project.capture(|| {
        let scoping = semantic.scoping();
        let root = scoping.root_scope_id();
        let (imported_recipes, imported_styles) =
            imported_recipe_bindings(project, file, &parsed.program, entrypoints);
        let mut evaluator = FileEvaluator::new(file, project, &semantic, &parsed.program);
        let recipes = recipe_bindings(&facts, &bindings, file, &mut evaluator, &imported_recipes);
        let styles = style_definitions(&facts, &bindings, entrypoints)
            .into_iter()
            .filter_map(|definition| {
                scoping
                    .get_binding(root, definition.name.as_str().into())
                    .map(|symbol| {
                        (
                            symbol,
                            (definition.call, definition.kind, definition.callee),
                        )
                    })
            })
            .collect();
        let imported = imported_styles
            .into_iter()
            .filter_map(|style| {
                scoping
                    .get_binding(root, style.local.as_str().into())
                    .map(|symbol| (symbol, (style.style, Arc::from(style.dependencies))))
            })
            .collect();
        let mut reader = Reader {
            facts: &facts,
            bindings: &bindings,
            entrypoints,
            evaluator: &mut evaluator,
            styles,
            imported,
            evaluated: HashMap::new(),
            recipes,
            config_recipes: HashMap::new(),
        };
        reader
            .components()
            .into_iter()
            .map(|declared| (declared.name, declared.component))
            .collect::<HashMap<_, _>>()
    });
    Some(Module {
        exports_functions: exports_functions(file, &parsed.program, !bindings.is_empty()),
        file: file.to_string(),
        components,
        imports,
        exports,
        forwarded,
        stars,
        reads,
        consumer: false,
    })
}

/// The consumer's own module, for resolving what its components render.
pub(super) fn consumer(file: &str, program: &Program<'_>, declared: &[Declared]) -> Arc<Module> {
    let (imports, exports, ..) = table(program);
    Arc::new(Module {
        file: file.to_string(),
        components: declared
            .iter()
            .map(|declared| (declared.name.clone(), declared.component.clone()))
            .collect(),
        imports,
        exports,
        forwarded: HashMap::new(),
        stars: Vec::new(),
        reads: Vec::new(),
        consumer: true,
        exports_functions: false,
    })
}

/// What a name a module binds renders as.
#[derive(Clone)]
pub(super) enum Target {
    /// A component the fold writes out, the module declaring it, and the modules reaching it read.
    Component(Arc<Component>, Arc<Module>, Vec<String>),
    /// A binding the module declares that is no such component.
    Opaque,
}

/// What an element passes a component, or a component the one it renders.
#[derive(Clone)]
enum Flow {
    /// What the element writes for an attribute, by index.
    Site(usize),
    Lit(Lit),
    /// An attribute a component writes as text, `"a &amp; b"`.
    Text(String),
    /// A class, composed so far.
    Class(Vec<Item>),
    /// What the element holds between its tags.
    Children,
    /// What the element writes for an attribute where it is not `undefined`, and a default where
    /// it is, as destructuring gives it.
    Defaulted(usize, Lit),
    /// A condition a component writes, over what the element writes.
    Test(Test<Read>),
    /// A function of the element's own module. See `Binding`.
    Binding(Binding),
    /// A function another module declares, by its file and its name there, which that module
    /// exports for the element's to import. See `Inliner::binding_exports`.
    Export {
        file: String,
        name: String,
    },
}

/// How an element written out names a function of the module declaring its component.
#[derive(Clone, Copy)]
enum Naming<'m> {
    /// As the module does: the element is in it.
    Local,
    /// Imported from the module, which exports it for that: the build lets it, and the module is
    /// one that does (`Module::exports_functions`).
    Imported(&'m Module),
    /// Not at all: the component stays one.
    Refused,
}

/// What the written-out element reads of what its element writes.
#[derive(Clone)]
enum Read {
    Site(usize),
    Defaulted(usize, Lit),
}

/// One argument of the written-out class.
#[derive(Clone)]
enum Item {
    Style(Arc<ModuleStyle>, Arc<[String]>),
    Literal(String),
    Site(usize),
    When(Test<Read>, Vec<Item>),
    Choose(Test<Read>, Vec<Item>, Vec<Item>),
    /// A recipe's class, each variant it selects decided, or read of what the element writes.
    Recipe(Arc<Recipe>, Vec<(String, Choice)>),
}

/// A variant a written-out recipe call selects.
#[derive(Clone)]
enum Choice {
    Lit(Lit),
    Read(Read),
}

/// The modules `items` read their styles and recipes from.
fn item_reads(items: &[Item], out: &mut Vec<String>) {
    for item in items {
        match item {
            Item::Style(_, read) => out.extend(read.iter().cloned()),
            Item::Recipe(recipe, _) => {
                out.extend(recipe.dependencies.iter().cloned());
                if !recipe.file_path.is_empty() {
                    out.push(normalize_path(&recipe.file_path));
                }
            }
            Item::When(_, value) => item_reads(value, out),
            Item::Choose(_, consequent, alternate) => {
                item_reads(consequent, out);
                item_reads(alternate, out);
            }
            Item::Literal(_) | Item::Site(_) => {}
        }
    }
}

/// An attribute of the element, as written.
struct Site<'a> {
    name: String,
    /// The attribute with the whitespace before it, which goes with it where it is removed.
    removal: Span,
    /// The value as written, `{…}` or `"…"`, empty for a shorthand.
    value: String,
    expression: Option<&'a Expression<'a>>,
    /// The value, where it is written as one.
    lit: Option<Lit>,
    /// A string the JSX writes with an entity in it, which means what it does only in JSX.
    entity: bool,
    /// What evaluating it can do. See `Effects`.
    inert: bool,
    calls: bool,
    bamboo: bool,
    jsx: bool,
    /// Solid's compiler surely gives it to a component as a getter, which runs it each time the
    /// component reads the prop and only then. See `Jsx::Solid`.
    getter: bool,
    /// Solid's compiled code might read something in it reactively. See `Jsx::Mixed`.
    reactive: bool,
    /// What it reads, where it is a read alone: `size`, `props.size`.
    plain: Option<String>,
}

impl Site<'_> {
    fn text(&self, source: &str) -> String {
        self.expression
            .map(|expression| expression.span().source_text(source).to_string())
            .unwrap_or_default()
    }
}

/// What evaluating an expression the element writes can do, outside any function it creates.
struct Effects<'v> {
    utf16: &'v Utf16,
    /// Calls of Bamboo's, by span, which the fold compiles or leaves as pure as they are.
    bamboo_calls: &'v HashSet<(u32, u32)>,
    /// Anything else that runs code: a call, `new`, a tagged template, a write, `await`, `yield`,
    /// `delete`, a class.
    calls: bool,
    bamboo: bool,
    jsx: bool,
    /// A call that is not Bamboo's, outside any element, which Solid's compiler gives a component
    /// as a getter wherever it is in a prop. A tagged template is one too for Solid 2's, but for
    /// Solid 1's only where it is the whole prop, evaluated once where it is anywhere else.
    getter: bool,
    /// Anything Solid's compiled code might read reactively: what runs code, a member, an element,
    /// a spread, `in`.
    reactive: bool,
}

impl Effects<'_> {
    fn runs(&mut self) {
        self.calls = true;
        self.reactive = true;
    }
}

impl<'a> Visit<'a> for Effects<'_> {
    fn visit_call_expression(&mut self, call: &CallExpression<'a>) {
        let span = self.utf16.span(call.span);
        if self.bamboo_calls.contains(&(span.start, span.end)) {
            self.bamboo = true;
        } else {
            self.runs();
            self.getter = true;
        }
        walk::walk_call_expression(self, call);
    }

    fn visit_new_expression(&mut self, it: &NewExpression<'a>) {
        self.runs();
        walk::walk_new_expression(self, it);
    }

    fn visit_tagged_template_expression(&mut self, it: &TaggedTemplateExpression<'a>) {
        self.runs();
        walk::walk_tagged_template_expression(self, it);
    }

    fn visit_update_expression(&mut self, it: &UpdateExpression<'a>) {
        self.runs();
        walk::walk_update_expression(self, it);
    }

    fn visit_assignment_expression(&mut self, it: &AssignmentExpression<'a>) {
        self.runs();
        walk::walk_assignment_expression(self, it);
    }

    fn visit_await_expression(&mut self, it: &AwaitExpression<'a>) {
        self.runs();
        walk::walk_await_expression(self, it);
    }

    fn visit_yield_expression(&mut self, it: &YieldExpression<'a>) {
        self.runs();
        walk::walk_yield_expression(self, it);
    }

    fn visit_import_expression(&mut self, it: &ImportExpression<'a>) {
        self.runs();
        walk::walk_import_expression(self, it);
    }

    fn visit_unary_expression(&mut self, it: &UnaryExpression<'a>) {
        if it.operator == UnaryOperator::Delete {
            self.runs();
        }
        walk::walk_unary_expression(self, it);
    }

    fn visit_member_expression(&mut self, it: &MemberExpression<'a>) {
        self.reactive = true;
        walk::walk_member_expression(self, it);
    }

    fn visit_spread_element(&mut self, it: &SpreadElement<'a>) {
        self.reactive = true;
        walk::walk_spread_element(self, it);
    }

    fn visit_binary_expression(&mut self, it: &BinaryExpression<'a>) {
        if it.operator == BinaryOperator::In {
            self.reactive = true;
        }
        walk::walk_binary_expression(self, it);
    }

    fn visit_class(&mut self, _: &Class<'a>) {
        self.runs();
    }

    // A function is created, not run.
    fn visit_function(&mut self, _: &Function<'a>, _: ScopeFlags) {}

    fn visit_arrow_function_expression(&mut self, _: &ArrowFunctionExpression<'a>) {}

    fn visit_jsx_element(&mut self, _: &JSXElement<'a>) {
        self.jsx = true;
        self.reactive = true;
    }

    fn visit_jsx_fragment(&mut self, _: &JSXFragment<'a>) {
        self.jsx = true;
        self.reactive = true;
    }
}

/// What compiles the build's JSX, which decides how an element's props reach its component.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Jsx {
    /// React's, or one like it: the element evaluates each prop once, where it is made, and a
    /// component it is given to can read its `type` or clone it.
    React,
    /// Solid's, in every module. A prop whose expression calls anything is a getter, which runs it
    /// each time the component reads the prop and only then, so written where each read is, it
    /// runs as often as it did. And what an element makes is DOM, or a getter making it: nothing a
    /// component can tell from the element it is written out to.
    Solid,
    /// Solid's in some modules, maybe: React's rules, and Solid's where they are stricter. A
    /// component destructuring its props reads each once, where it is made, so one it reads
    /// reactively is not written where it is read.
    Mixed,
}

/// Where what a function returns goes. See `Inliner::returned`.
enum Returned {
    /// It is a component's, rendered where the component is.
    Rendered,
    /// Into an array a `.map()` makes, where that call is.
    Into(NodeId),
}

/// What a component writes out to, once every component it renders is.
struct Written {
    tag: String,
    intrinsic: bool,
    attributes: Vec<(String, Flow)>,
    /// It renders what the element holds between its tags.
    children: bool,
    /// What it holds besides, where the component writes more than its children.
    template: Option<Vec<Held>>,
}

/// What writing a template out reads and adds to.
struct Writing<'w, 'a> {
    scope: ScopeId,
    /// Where the element starts.
    at: u32,
    sites: &'w [Site<'a>],
    copies: &'w mut [u32],
    classed: &'w mut [bool],
    dependencies: &'w mut Vec<String>,
    parts: &'w mut Parts,
    classes: &'w mut Vec<FoldCall>,
}

impl Writing<'_, '_> {
    /// What the element passes at `index` is read `times` more, somewhere other than a class.
    fn copied(&mut self, index: usize, times: u32) {
        self.copies[index] += times;
        self.classed[index] = false;
    }
}

/// A literal as an element's child: a string or number as one, and `null` for the rest, which
/// React and Solid render as nothing, between texts JSX keeps apart.
fn rendered(value: &Lit) -> String {
    match value {
        Lit::Str(_) | Lit::Num(_) => format!("{{{}}}", value.source()),
        Lit::Bool(_) | Lit::Null | Lit::Undefined => "{null}".into(),
    }
}

/// A condition as code, each read of what the element passes counted as a copy of it.
fn test_text(
    test: &Test<Read>,
    sites: &[Site<'_>],
    source: &str,
    copies: &mut [u32],
    classed: &mut [bool],
) -> String {
    render(test, &mut |read| match read {
        Read::Site(index) => {
            copies[*index] += 1;
            classed[*index] = false;
            format!("({})", sites[*index].text(source))
        }
        Read::Defaulted(index, default) => {
            copies[*index] += 2;
            classed[*index] = false;
            let value = sites[*index].text(source);
            format!("(({value}) === void 0 ? {} : ({value}))", default.source())
        }
    })
}

/// Writes out the elements of one module.
pub(super) struct Inliner<'i, 'a, 'p> {
    pub project: &'i ProjectEvaluator<'p>,
    pub entrypoints: &'i FoldEntrypoints<'i>,
    pub facts: &'i ModuleFacts<'a>,
    pub utf16: &'i Utf16,
    pub scope: &'i CxScope<'i>,
    pub bindings: &'i HashMap<SymbolId, BambooBinding>,
    /// Bamboo's calls in the module, by span.
    pub bamboo_calls: &'i HashSet<(u32, u32)>,
    pub helper_names: &'i [&'i str],
    pub jsx: Jsx,
    pub module: Arc<Module>,
    /// The module's own components, by symbol.
    pub local: HashMap<SymbolId, Arc<Component>>,
    pub memo: HashMap<String, Option<Arc<Module>>>,
    /// The next span past the end of the module, for what an element's class is composed of.
    pub next: u32,
    /// The styles those compositions name, as imported styles.
    pub styles: Vec<FoldImportedStyle>,
    /// The name each style is given among `styles`, by the style, which the entry holds so that no
    /// other takes its address.
    pub style_names: HashMap<usize, (Arc<ModuleStyle>, String)>,
    /// Imported styles an element's own `cx()` names, composed into its component's class.
    pub named: HashSet<String>,
    /// The element each of `inlines` is written out from, in its order.
    pub elements: Vec<NodeId>,
    /// The recipes those compositions call, as imported recipes.
    pub recipes: Vec<FoldImportedRecipe>,
    /// The name each recipe is given among `recipes`, by the recipe, as `style_names` has styles.
    pub recipe_names: HashMap<usize, (Arc<Recipe>, String)>,
    /// The recipe calls the class of the element being written out composes.
    pub recipe_calls: Vec<FoldCall>,
    /// The helpers a binding shadows where that element is.
    pub shadowed: Vec<String>,
    /// Whether Solid's compiled code might read what that element holds between its tags
    /// reactively, which a component destructuring `children` reads once. See `Jsx::Mixed`.
    pub reactive_children: bool,
    /// What each name a module imports is, by the module's file and the name: every element naming
    /// it resolves it alike, and a page names the same few many times.
    pub targets: HashMap<(String, String), Target>,
    /// The attributes an element written out copies where its component reads them. A copy is the
    /// source as written, so an element in one renders its component wherever the copy is,
    /// whatever is written where the attribute itself is.
    pub copied: Vec<FoldSpan>,
    /// The name the module imports each function another declares by, by that module's file and
    /// the function's name there: `__bambooFn0`, lengthened until the module never spells it.
    pub binding_locals: HashMap<(String, String), String>,
    /// The functions the element being written out imports. See `FoldInline::imports`.
    pub binding_imports: Vec<FoldInlineImport>,
}

impl<'a> Inliner<'_, 'a, '_> {
    /// The JSX roots of local functions nobody can call once every proposed inline has
    /// been applied. Work
    /// backwards through chains: once the only caller of A was written out, the <B> that
    /// A returns is no longer a caller of B. An export, a non-tag read, one tag left as
    /// written or one in an attribute an element copies (`copied`) keeps the function and
    /// everything it calls.
    pub(super) fn inlined_roots(&self, inlines: &[FoldInline]) -> Vec<FoldSpan> {
        let semantic = self.facts.semantic;
        let scoping = semantic.scoping();
        if inlines.is_empty()
            || self.local.is_empty()
            || scoping.root_scope_flags().contains_direct_eval()
        {
            return Vec::new();
        }
        let nodes = semantic.nodes();
        let mut replaced: HashSet<u32> = inlines.iter().map(|inline| inline.span.start).collect();
        let exported: HashSet<_> = self.module.exports.values().map(String::as_str).collect();
        let mut pending = Vec::new();
        for (&symbol, component) in &self.local {
            if exported.contains(scoping.symbol_name(symbol)) {
                continue;
            }
            // A wrapper such as memo() can receive and keep the function independently
            // of the binding. Only a function bound directly to its name qualifies.
            match nodes.kind(scoping.symbol_declaration(symbol)) {
                AstKind::Function(_) => {}
                AstKind::VariableDeclarator(decl)
                    if matches!(
                        decl.init.as_ref().map(unwrap),
                        Some(
                            Expression::ArrowFunctionExpression(_)
                                | Expression::FunctionExpression(_)
                        )
                    ) => {}
                _ => continue,
            }
            let reads = scoping
                .get_resolved_references(symbol)
                .map(|reference| {
                    let tag = nodes.parent_id(reference.node_id());
                    if !matches!(
                        nodes.kind(tag),
                        AstKind::JSXOpeningElement(_) | AstKind::JSXClosingElement(_)
                    ) {
                        return None;
                    }
                    let AstKind::JSXElement(element) = nodes.parent_kind(tag) else {
                        return None;
                    };
                    let start = self.utf16.at(element.span.start);
                    if self
                        .copied
                        .iter()
                        .any(|span| span.start <= start && start < span.end)
                    {
                        return None;
                    }
                    Some(start)
                })
                .collect::<Option<Vec<_>>>();
            if let Some(reads) = reads
                && !reads.is_empty()
            {
                pending.push((self.utf16.span(component.root), reads));
            }
        }
        let mut roots = Vec::new();
        loop {
            let before = pending.len();
            pending.retain(|(root, reads)| {
                if !reads.iter().all(|start| replaced.contains(start)) {
                    return true;
                }
                roots.push(*root);
                replaced.insert(root.start);
                false
            });
            if pending.len() == before {
                break;
            }
        }
        roots.sort_unstable_by_key(|span| span.start);
        roots
    }

    /// Every element of the module whose component is written out, outermost first.
    pub(super) fn inlines(&mut self) -> Vec<FoldInline> {
        let semantic = self.facts.semantic;
        // An element some component of the module returns is that component, which an element of
        // it is written out to wherever it is used.
        let roots: HashSet<(u32, u32)> = self
            .module
            .components
            .values()
            .map(|component| (component.root.start, component.root.end))
            .collect();
        // Elements written out to an intrinsic one, which holds their children where they are.
        let mut opened: HashSet<(u32, u32)> = HashSet::new();
        let mut inlines: Vec<FoldInline> = Vec::new();
        for node in semantic.nodes().iter() {
            let AstKind::JSXElement(element) = node.kind() else {
                continue;
            };
            if roots.contains(&(element.span.start, element.span.end)) {
                continue;
            }
            let reaches = match self.jsx {
                // Anywhere, but in what an element written out before it removes, which is written
                // as it is wherever it is copied to.
                Jsx::Solid => {
                    let span = self.utf16.span(element.span);
                    !inlines
                        .iter()
                        .flat_map(|inline| &inline.removed)
                        .any(|removed| removed.start <= span.start && span.end <= removed.end)
                }
                Jsx::React | Jsx::Mixed => self.unexamined(node.id(), &opened),
            };
            if !reaches {
                continue;
            }
            if let Some((inline, intrinsic)) = self.inline(element, node.scope_id()) {
                if intrinsic {
                    opened.insert((element.span.start, element.span.end));
                }
                inlines.push(inline);
                self.elements.push(node.id());
            }
        }
        inlines
    }

    /// Whether no code is handed the element to look at. A component given an element can read its
    /// `type`, as `child.type === Tab` does, or clone it with props of its own, as a `Slot` does,
    /// and either sees the element rather than the component once it is written out. So the
    /// element has to reach the page itself: it is a child of an intrinsic element, or of one
    /// written out to an intrinsic element, or what a component returns, through parentheses,
    /// conditions, arrays, fragments and the callback of a `.map()` on the way. Anything else hands
    /// it to code the fold does not read: a variable, a prop, what a helper returns, a callback
    /// another component calls.
    fn unexamined(&self, node: NodeId, opened: &HashSet<(u32, u32)>) -> bool {
        let nodes = self.facts.semantic.nodes();
        let mut current = node;
        loop {
            let span = nodes.kind(current).span();
            let parent = nodes.parent_id(current);
            match nodes.kind(parent) {
                AstKind::ParenthesizedExpression(_)
                | AstKind::TSAsExpression(_)
                | AstKind::TSSatisfiesExpression(_)
                | AstKind::TSNonNullExpression(_)
                | AstKind::ChainExpression(_)
                | AstKind::LogicalExpression(_)
                | AstKind::ArrayExpression(_)
                | AstKind::JSXExpressionContainer(_)
                | AstKind::JSXFragment(_) => current = parent,
                AstKind::ConditionalExpression(conditional) => {
                    if conditional.test.span().contains_inclusive(span) {
                        return false;
                    }
                    current = parent;
                }
                AstKind::JSXElement(element) => {
                    return match &element.opening_element.name {
                        JSXElementName::Identifier(_) => true,
                        _ => opened.contains(&(element.span.start, element.span.end)),
                    };
                }
                // The body of `() => <Item />`.
                AstKind::ArrowFunctionExpression(_) => match self.returned(parent) {
                    Some(Returned::Rendered) => return true,
                    Some(Returned::Into(next)) => current = next,
                    None => return false,
                },
                AstKind::ReturnStatement(_) => {
                    let function = nodes.ancestor_ids(parent).find(|id| {
                        matches!(
                            nodes.kind(*id),
                            AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)
                        )
                    });
                    match function.and_then(|function| self.returned(function)) {
                        Some(Returned::Rendered) => return true,
                        Some(Returned::Into(next)) => current = next,
                        None => return false,
                    }
                }
                _ => return false,
            }
        }
    }

    /// Where what `function` returns goes: rendered, where it is a component, or into the array a
    /// `.map()` it is the callback of makes.
    fn returned(&self, function: NodeId) -> Option<Returned> {
        let nodes = self.facts.semantic.nodes();
        let span = nodes.kind(function).span();
        if let AstKind::Function(declared) = nodes.kind(function)
            && declared.is_declaration()
            && let Some(id) = &declared.id
        {
            return (component_name(&id.name) && !self.called(id.symbol_id.get()?))
                .then_some(Returned::Rendered);
        }
        let parent = nodes.parent_id(function);
        match nodes.kind(parent) {
            AstKind::CallExpression(call) => {
                let index = call
                    .arguments
                    .iter()
                    .position(|argument| argument.span() == span)?;
                let (name, object) = match unwrap(&call.callee) {
                    Expression::StaticMemberExpression(member) => {
                        (member.property.name.as_str(), Some(unwrap(&member.object)))
                    }
                    Expression::Identifier(identifier) => (identifier.name.as_str(), None),
                    _ => return None,
                };
                let scoping = self.facts.semantic.scoping();
                match (name, index) {
                    ("map" | "flatMap", 0) if object.is_some() => Some(Returned::Into(parent)),
                    // `Array.from({ length }, (_, index) => <Tab />)`, the global's.
                    ("from", 1)
                        if matches!(object, Some(Expression::Identifier(array))
                            if array.name == "Array" && resolve(scoping, array).is_none()) =>
                    {
                        Some(Returned::Into(parent))
                    }
                    // A component, rendered as the function it wraps is.
                    ("memo" | "forwardRef", 0) => Some(Returned::Rendered),
                    _ => None,
                }
            }
            AstKind::VariableDeclarator(declarator) => match &declarator.id {
                BindingPattern::BindingIdentifier(id)
                    if declarator
                        .init
                        .as_ref()
                        .is_some_and(|init| init.span() == span) =>
                {
                    (component_name(&id.name) && !self.called(id.symbol_id.get()?))
                        .then_some(Returned::Rendered)
                }
                _ => None,
            },
            // `export default () => …`, as a route's page is written.
            AstKind::ExportDefaultDeclaration(_) => Some(Returned::Rendered),
            _ => None,
        }
    }

    /// Whether the module calls the component itself, `Header()`, which hands what it returns to
    /// wherever the call is rather than rendering it.
    fn called(&self, symbol: SymbolId) -> bool {
        let semantic = self.facts.semantic;
        semantic
            .scoping()
            .get_resolved_references(symbol)
            .any(|reference| {
                let span = semantic.nodes().kind(reference.node_id()).span();
                matches!(
                    semantic.nodes().parent_kind(reference.node_id()),
                    AstKind::CallExpression(call) if call.callee.span() == span
                )
            })
    }

    /// Whether an element at `at`, in `scope`, names `binding` as its module does: nothing between
    /// shadows it, and its value is there when the element is made, which an element in a function
    /// is only once the module has run.
    fn names(&self, binding: &Binding, scope: ScopeId, at: u32) -> bool {
        let scoping = self.facts.semantic.scoping();
        scoping.find_binding(scope, binding.name.as_str().into()) == Some(binding.symbol)
            && (at >= binding.from
                || scoping
                    .scope_ancestors(scope)
                    .any(|ancestor| scoping.scope_flags(ancestor).is_function()))
    }

    fn synthetic(&mut self) -> FoldSpan {
        let start = self.next;
        self.next += 2;
        FoldSpan {
            start,
            end: start + 1,
        }
    }

    /// The name the module imports `name` of `file` by, for the element being written out, which
    /// imports it. Under a stem the module never spells, so it shadows nothing and nothing shadows
    /// it wherever the element is.
    fn binding_import(&mut self, file: &str, name: &str) -> String {
        let key = (file.to_string(), name.to_string());
        let local = if let Some(local) = self.binding_locals.get(&key) {
            local.clone()
        } else {
            let mut stem = String::from("__bambooFn");
            while self.facts.source.contains(stem.as_str()) {
                stem.push('_');
            }
            let local = format!("{stem}{}", self.binding_locals.len());
            self.binding_locals.insert(key, local.clone());
            local
        };
        if !self
            .binding_imports
            .iter()
            .any(|import| import.local == local)
        {
            self.binding_imports.push(FoldInlineImport {
                file: file.to_string(),
                exported: binding_export_name(name),
                local: local.clone(),
            });
        }
        local
    }

    /// The functions of the module a module writing one of its components out may name, each to
    /// export by `binding_export_name` for that module to import (`Flow::Export`), as
    /// `attribute_functions` finds them. Only where the build lets it, which it lets every module
    /// alike.
    ///
    /// Found in the text folded here, the bundler's, while the module importing it reads its file.
    /// A plugin ahead of this one may rewrite what that text says of the components, as React's
    /// compiler memoizes a component's body, which then reads as none, but keeps what this reads:
    /// the attributes, the names each statement reads, what the module exports. One that compiles
    /// the JSX away, as Solid's listed first does, compiles every module's, and no module writes
    /// a component out to import anything. A function the text does not declare, or already
    /// exports by that name, is not exported: what it is, that text says.
    pub(super) fn binding_exports(&self) -> Vec<FoldBindingExport> {
        if !self.entrypoints.export_bindings
            || !exports_functions(
                &self.module.file,
                self.facts.program,
                !self.bindings.is_empty(),
            )
        {
            return Vec::new();
        }
        attribute_functions(self.facts.semantic, self.facts.program)
            .into_iter()
            .filter(|function| {
                !self
                    .module
                    .exports
                    .contains_key(&binding_export_name(function))
            })
            .map(|function| FoldBindingExport {
                exported: binding_export_name(&function),
                local: function,
            })
            .collect()
    }

    /// The element written out, and whether it is written out to an intrinsic element.
    fn inline(
        &mut self,
        element: &'a JSXElement<'a>,
        scope: ScopeId,
    ) -> Option<(FoldInline, bool)> {
        self.binding_imports.clear();
        let opening = &element.opening_element;
        let JSXElementName::IdentifierReference(reference) = &opening.name else {
            return None;
        };
        if opening.type_arguments.is_some() {
            return None;
        }
        let scoping = self.facts.semantic.scoping();
        let symbol = resolve(scoping, reference)?;
        let (component, module, mut dependencies) = match self.local.get(&symbol) {
            Some(component) => (component.clone(), self.module.clone(), Vec::new()),
            None => {
                // An import, named where nothing shadows it.
                if scoping.get_binding(scoping.root_scope_id(), reference.name.as_str().into())
                    != Some(symbol)
                    || !self.module.imports.contains_key(reference.name.as_str())
                {
                    return None;
                }
                let module = self.module.clone();
                match self.target(&module, reference.name.as_str())? {
                    Target::Component(component, module, dependencies) => {
                        (component, module, dependencies)
                    }
                    Target::Opaque => return None,
                }
            }
        };

        let mut sites = Vec::new();
        let mut incoming = Vec::new();
        for item in &opening.attributes {
            let JSXAttributeItem::Attribute(attribute) = item else {
                return None;
            };
            let JSXAttributeName::Identifier(name) = &attribute.name else {
                return None;
            };
            let name = name.name.as_str();
            // React's and Solid's, not the component's.
            if name == "key" {
                continue;
            }
            if name == "children" || sites.iter().any(|site: &Site| site.name == name) {
                return None;
            }
            incoming.push((name.to_string(), Flow::Site(sites.len())));
            sites.push(self.site(attribute, name)?);
        }
        let holds = element.children.iter().any(|child| match child {
            JSXChild::Text(text) => !blank(&text.value),
            JSXChild::ExpressionContainer(container) => {
                container.expression.as_expression().is_some()
            }
            _ => true,
        });
        if holds {
            incoming.push(("children".into(), Flow::Children));
        }
        // An element it holds makes the same DOM wherever it is made; an expression can be read
        // reactively.
        self.reactive_children = self.jsx != Jsx::React
            && element.children.iter().any(|child| match child {
                JSXChild::ExpressionContainer(container) => container
                    .expression
                    .as_expression()
                    .is_some_and(|expression| self.effects(expression).reactive),
                JSXChild::Spread(_) => true,
                JSXChild::Text(_) | JSXChild::Element(_) | JSXChild::Fragment(_) => false,
            });

        let written = self.expand(&component, &module, incoming, &sites, 0, &mut dependencies)?;
        if holds && !written.children {
            return None;
        }
        if !written.intrinsic {
            // A component of the module, named at the element as the module names it.
            let name = written.tag.as_str();
            let bound = scoping.get_binding(scoping.root_scope_id(), name.into());
            if bound.is_none() || scoping.find_binding(scope, name.into()) != bound {
                return None;
            }
        }

        let mut copies = vec![0u32; sites.len()];
        // Every copy of the attribute is an argument of the class, which the fold composes or
        // copies itself.
        let mut classed = vec![true; sites.len()];
        let mut kept = vec![false; sites.len()];
        let mut attributes = Vec::new();
        let mut class = None;
        for (name, flow) in written.attributes {
            match flow {
                Flow::Site(index) if sites[index].name == name => kept[index] = true,
                Flow::Site(index) => {
                    copies[index] += 1;
                    classed[index] = false;
                    let site = &sites[index];
                    attributes.push(FoldInlineAttribute {
                        text: Some(if site.value.is_empty() {
                            name.clone()
                        } else {
                            format!("{name}={}", site.value)
                        }),
                        name,
                    });
                }
                // An intrinsic element is given no attribute for `undefined`; a component is given
                // the prop, which it can tell from one it is not given.
                Flow::Lit(Lit::Undefined) if written.intrinsic => {}
                Flow::Lit(value) => attributes.push(FoldInlineAttribute {
                    text: Some(literal_attribute(&name, &value)),
                    name,
                }),
                Flow::Text(text) => attributes.push(FoldInlineAttribute {
                    text: Some(format!("{name}={text}")),
                    name,
                }),
                Flow::Test(test) => {
                    let text =
                        test_text(&test, &sites, self.facts.source, &mut copies, &mut classed);
                    attributes.push(FoldInlineAttribute {
                        text: Some(format!("{name}={{{text}}}")),
                        name,
                    });
                }
                Flow::Binding(binding) => {
                    if !self.names(&binding, scope, element.span.start) {
                        return None;
                    }
                    attributes.push(FoldInlineAttribute {
                        text: Some(format!("{name}={{{}}}", binding.name)),
                        name,
                    });
                }
                Flow::Export {
                    file,
                    name: function,
                } => {
                    let local = self.binding_import(&file, &function);
                    attributes.push(FoldInlineAttribute {
                        text: Some(format!("{name}={{{local}}}")),
                        name,
                    });
                }
                Flow::Defaulted(index, default) => {
                    copies[index] += 2;
                    classed[index] = false;
                    let value = sites[index].text(self.facts.source);
                    attributes.push(FoldInlineAttribute {
                        text: Some(format!(
                            "{name}={{({value}) === void 0 ? {} : ({value})}}",
                            default.source()
                        )),
                        name,
                    });
                }
                Flow::Class(items) => {
                    if class.is_some() {
                        return None;
                    }
                    class = Some((name.clone(), items));
                    attributes.push(FoldInlineAttribute { name, text: None });
                }
                Flow::Children => return None,
            }
        }

        let mut sink = false;
        self.recipe_calls.clear();
        let class = match class {
            None => None,
            Some((name, items)) => {
                sink = written.intrinsic && matches!(name.as_str(), "className" | "class");
                item_reads(&items, &mut dependencies);
                Some(self.class_call(&items, scope, &sites, &mut copies, &mut classed)?)
            }
        };
        let template = match &written.template {
            None => None,
            Some(held) => {
                let mut parts = Parts::default();
                let mut classes = Vec::new();
                let mut writing = Writing {
                    scope,
                    at: element.span.start,
                    sites: &sites,
                    copies: &mut copies,
                    classed: &mut classed,
                    dependencies: &mut dependencies,
                    parts: &mut parts,
                    classes: &mut classes,
                };
                self.write(held, &mut writing)?;
                let (open, close) = self.ends(element)?;
                Some(FoldTemplate {
                    before: parts.before,
                    after: parts.after,
                    classes,
                    open,
                    close,
                })
            }
        };

        // What the element passes is evaluated where the written-out element reads it: copied
        // where it reads it twice, only where it reads and runs nothing; moved or dropped, only
        // where it runs nothing but Bamboo's own calls, which a class composes. Solid's getter
        // already runs where each read is, as often as the component reads it, so it is copied
        // there however often that is, and dropped where nothing reads it. The fold compiles a
        // Bamboo call where it is written, and composes it where a class is, but not in a copy.
        for (index, site) in sites.iter().enumerate() {
            let safe = if site.getter && self.jsx == Jsx::Solid {
                match (kept[index], copies[index]) {
                    (_, 0) => true,
                    (false, 1) if classed[index] => true,
                    _ => !site.bamboo,
                }
            } else {
                match (kept[index], copies[index]) {
                    (true, 0) => true,
                    (false, 0) => !site.calls && !site.jsx,
                    (false, 1) if classed[index] => !site.calls && !site.jsx,
                    (false, 1) => !site.calls && !site.jsx && !site.bamboo,
                    _ => site.inert && !site.bamboo,
                }
            };
            if !safe {
                return None;
            }
        }
        for (index, site) in sites.iter().enumerate() {
            if copies[index] > 0
                && let Some(expression) = site.expression
            {
                self.copied.push(self.utf16.span(expression.span()));
            }
        }

        let removed = sites
            .iter()
            .enumerate()
            .filter(|(index, _)| !kept[*index])
            .map(|(_, site)| self.utf16.span(site.removal))
            .collect();
        let consumer = normalize_path(&self.module.file);
        dependencies.retain(|dependency| *dependency != consumer);
        dependencies.sort();
        dependencies.dedup();
        let intrinsic = written.intrinsic;
        let inline = FoldInline {
            name: reference.name.to_string(),
            span: self.utf16.span(element.span),
            opening_name: self.utf16.span(reference.span),
            closing_name: element
                .closing_element
                .as_ref()
                .map(|closing| self.utf16.span(closing.name.span())),
            tag: written.tag,
            attributes,
            removed,
            class,
            sink,
            recipes: std::mem::take(&mut self.recipe_calls),
            template,
            imports: std::mem::take(&mut self.binding_imports),
            dependencies,
        };
        Some((inline, intrinsic))
    }

    /// What a template writes, into `writing.parts`.
    fn write(&mut self, held: &[Held], writing: &mut Writing<'_, 'a>) -> Option<()> {
        let source = self.facts.source;
        for node in held {
            match node {
                Held::Text(text) => writing.parts.jsx_text(text),
                Held::Children => writing.parts.children(),
                Held::Prop(flow) => {
                    let text = match flow {
                        Flow::Lit(value) => rendered(value),
                        Flow::Test(test) => format!(
                            "{{{}}}",
                            test_text(test, writing.sites, source, writing.copies, writing.classed)
                        ),
                        Flow::Site(index) => match &writing.sites[*index].lit {
                            Some(value) => rendered(value),
                            None => {
                                let site = &writing.sites[*index];
                                if site.entity || site.expression.is_none() {
                                    return None;
                                }
                                writing.copied(*index, 1);
                                format!("{{({})}}", site.text(source))
                            }
                        },
                        Flow::Defaulted(index, default) => {
                            writing.copied(*index, 2);
                            let value = writing.sites[*index].text(source);
                            format!(
                                "{{(({value}) === void 0 ? {} : ({value}))}}",
                                default.source()
                            )
                        }
                        Flow::Text(_)
                        | Flow::Class(_)
                        | Flow::Children
                        | Flow::Binding(_)
                        | Flow::Export { .. } => {
                            return None;
                        }
                    };
                    writing.parts.text(&text);
                }
                Held::Element {
                    tag,
                    attributes,
                    content,
                    closes,
                } => {
                    writing.parts.text(&format!("<{tag}"));
                    for (name, flow) in attributes {
                        match flow {
                            Flow::Site(index) => {
                                writing.copied(*index, 1);
                                let site = &writing.sites[*index];
                                writing.parts.text(&if site.value.is_empty() {
                                    format!(" {name}")
                                } else {
                                    format!(" {name}={}", site.value)
                                });
                            }
                            Flow::Lit(Lit::Undefined) => {}
                            Flow::Lit(value) => writing
                                .parts
                                .text(&format!(" {}", literal_attribute(name, value))),
                            Flow::Text(text) => writing.parts.text(&format!(" {name}={text}")),
                            Flow::Test(test) => {
                                let text = test_text(
                                    test,
                                    writing.sites,
                                    source,
                                    writing.copies,
                                    writing.classed,
                                );
                                writing.parts.text(&format!(" {name}={{{text}}}"));
                            }
                            Flow::Binding(binding) => {
                                if !self.names(binding, writing.scope, writing.at) {
                                    return None;
                                }
                                writing.parts.text(&format!(" {name}={{{}}}", binding.name));
                            }
                            Flow::Export {
                                file,
                                name: function,
                            } => {
                                let local = self.binding_import(file, function);
                                writing.parts.text(&format!(" {name}={{{local}}}"));
                            }
                            Flow::Defaulted(index, default) => {
                                writing.copied(*index, 2);
                                let value = writing.sites[*index].text(source);
                                writing.parts.text(&format!(
                                    " {name}={{({value}) === void 0 ? {} : ({value})}}",
                                    default.source()
                                ));
                            }
                            Flow::Class(items) => {
                                item_reads(items, writing.dependencies);
                                let call = self.class_call(
                                    items,
                                    writing.scope,
                                    writing.sites,
                                    writing.copies,
                                    writing.classed,
                                )?;
                                writing.parts.text(&format!(" {name}="));
                                writing.parts.class(writing.classes.len() as u32);
                                writing.classes.push(call);
                            }
                            Flow::Children => return None,
                        }
                    }
                    if *closes && content.is_empty() {
                        writing.parts.text(" />");
                    } else {
                        writing.parts.text(">");
                        self.write(content, writing)?;
                        writing.parts.text(&format!("</{tag}>"));
                    }
                }
            }
        }
        Some(())
    }

    /// Where the element's opening tag ends, and its closing tag starts, as `FoldTemplate` has them.
    fn ends(&self, element: &JSXElement<'_>) -> Option<(u32, FoldSpan)> {
        let opening = &element.opening_element;
        if let Some(closing) = &element.closing_element {
            let at = self.utf16.at(closing.span.start);
            return Some((
                self.utf16.at(opening.span.end),
                FoldSpan { start: at, end: at },
            ));
        }
        // `/>`, and whatever whitespace is written between them.
        let bytes = self.facts.source.as_bytes();
        let end = opening.span.end as usize;
        let mut slash = end.checked_sub(2)?;
        while bytes[slash].is_ascii_whitespace() {
            slash = slash.checked_sub(1)?;
        }
        (bytes[slash] == b'/').then(|| {
            let span = self.utf16.span(Span::new(slash as u32, end as u32));
            (span.start, span)
        })
    }

    fn effects(&self, expression: &Expression<'a>) -> Effects<'_> {
        let mut effects = Effects {
            utf16: self.utf16,
            bamboo_calls: self.bamboo_calls,
            calls: false,
            bamboo: false,
            jsx: false,
            getter: false,
            reactive: false,
        };
        effects.visit_expression(expression);
        effects
    }

    fn site(&self, attribute: &'a JSXAttribute<'a>, name: &str) -> Option<Site<'a>> {
        let source = self.facts.source;
        let scoping = self.facts.semantic.scoping();
        let mut start = attribute.span.start as usize;
        while start > 0 && source.as_bytes()[start - 1].is_ascii_whitespace() {
            start -= 1;
        }
        let mut site = Site {
            name: name.to_string(),
            removal: Span::new(start as u32, attribute.span.end),
            value: String::new(),
            expression: None,
            lit: None,
            entity: false,
            inert: true,
            calls: false,
            bamboo: false,
            jsx: false,
            getter: false,
            reactive: false,
            plain: None,
        };
        match &attribute.value {
            None => site.lit = Some(Lit::Bool(true)),
            Some(JSXAttributeValue::StringLiteral(literal)) => {
                site.value = literal.span.source_text(source).to_string();
                if literal.value.contains('&') || literal.lone_surrogates {
                    site.entity = true;
                } else {
                    site.lit = Some(Lit::Str(literal.value.to_string()));
                }
            }
            Some(JSXAttributeValue::ExpressionContainer(container)) => {
                let expression = container.expression.as_expression()?;
                site.value = container.span.source_text(source).to_string();
                site.expression = Some(expression);
                site.lit = literal_of(expression, scoping);
                site.inert = runs_nothing(expression);
                site.plain = plain_read(expression);
                let effects = self.effects(expression);
                site.calls = effects.calls;
                site.jsx = effects.jsx;
                site.bamboo = effects.bamboo || self.scope.holds_guarded_read(expression.span());
                site.reactive = effects.reactive;
                // An element is a getter only where the compiler looks into elements, and a
                // comment can be the marker of one evaluated once, `/*@once*/`.
                site.getter = effects.getter
                    && !effects.jsx
                    && !self
                        .facts
                        .program
                        .comments
                        .iter()
                        .any(|comment| container.span.contains_inclusive(comment.span));
            }
            Some(_) => return None,
        }
        Some(site)
    }

    /// What a name `module` binds renders as.
    fn target(&mut self, module: &Arc<Module>, local: &str) -> Option<Target> {
        if let Some(component) = module.components.get(local) {
            return Some(Target::Component(
                component.clone(),
                module.clone(),
                Vec::new(),
            ));
        }
        let Some((specifier, imported)) = module.imports.get(local) else {
            return Some(Target::Opaque);
        };
        if self.entrypoints.is_bamboo(specifier) {
            return None;
        }
        let key = (module.file.clone(), local.to_string());
        if let Some(target) = self.targets.get(&key) {
            return Some(target.clone());
        }
        let target = self.imported(module, specifier, imported);
        self.targets.insert(key, target.clone());
        Some(target)
    }

    /// What `module` imports as `imported` from `specifier`, which is not Bamboo's.
    fn imported(&mut self, module: &Arc<Module>, specifier: &str, imported: &str) -> Target {
        // One the fold cannot read is a component it does not write out, which the module importing
        // it can still name.
        let Some(target) = self
            .project
            .resolve_specifier(&module.file, specifier)
            .and_then(|target| own_module(self.project, target))
        else {
            return Target::Opaque;
        };
        let normalized = normalize_path(&target);
        let Some((declaring, name, mut dependencies)) =
            self.find(&target, imported, &mut HashSet::new(), vec![normalized])
        else {
            return Target::Opaque;
        };
        let Some(component) = declaring.components.get(&name).cloned() else {
            return Target::Opaque;
        };
        dependencies.push(normalize_path(&declaring.file));
        dependencies.extend(declaring.reads.iter().cloned());
        Target::Component(component, declaring, dependencies)
    }

    /// The module declaring what `file` exports as `name`, the name there, and the modules a
    /// route to it crossed.
    fn find(
        &mut self,
        file: &str,
        name: &str,
        seen: &mut HashSet<(String, String)>,
        through: Vec<String>,
    ) -> Option<(Arc<Module>, String, Vec<String>)> {
        if !seen.insert((normalize_path(file), name.to_string())) {
            return None;
        }
        let found = module(self.project, file, self.entrypoints, &mut self.memo)?;
        let follow = |inliner: &mut Self,
                      specifier: &str,
                      imported: &str,
                      seen: &mut HashSet<(String, String)>,
                      mut through: Vec<String>| {
            if inliner.entrypoints.is_bamboo(specifier) {
                return None;
            }
            let target = own_module(
                inliner.project,
                inliner.project.resolve_specifier(file, specifier)?,
            )?;
            through.push(normalize_path(&target));
            inliner.find(&target, imported, seen, through)
        };
        if let Some(local) = found.exports.get(name) {
            if found.components.contains_key(local) {
                return Some((found.clone(), local.clone(), through));
            }
            let (specifier, imported) = found.imports.get(local)?.clone();
            return follow(self, &specifier, &imported, seen, through);
        }
        if let Some((specifier, imported)) = found.forwarded.get(name).cloned() {
            return follow(self, &specifier, &imported, seen, through);
        }
        if name == "default" {
            return None;
        }
        let mut hit = None;
        for star in found.stars.clone() {
            if let Some(next) = follow(self, &star, name, seen, through.clone()) {
                if hit.is_some() {
                    return None;
                }
                hit = Some(next);
            }
        }
        hit
    }

    /// The props a component is handed, as it reads them, and what it writes out to.
    fn expand(
        &mut self,
        component: &Component,
        module: &Arc<Module>,
        incoming: Vec<(String, Flow)>,
        sites: &[Site<'a>],
        depth: u32,
        dependencies: &mut Vec<String>,
    ) -> Option<Written> {
        if depth > DEPTH {
            return None;
        }
        // Solid's component destructuring its props reads each once, where it is made, and
        // untracked: what it reads reactively written where it is read would be read again as it
        // changes.
        if self.jsx != Jsx::React
            && let Shape::Destructured { keys, rest } = &component.shape
            && incoming.iter().any(|(name, flow)| {
                (*rest || keys.iter().any(|(key, _)| key == name))
                    && reactive(flow, sites, self.reactive_children)
            })
        {
            return None;
        }
        // A ref goes where `forwardRef()` gives it, which a component that is not one has no say in.
        if !component.forwards_ref
            && incoming
                .iter()
                .any(|(name, flow)| name == REF && !matches!(flow, Flow::Lit(Lit::Undefined)))
        {
            return None;
        }
        let bound = |key: &str| bound(component, &incoming, key, sites);
        let naming = if module.consumer {
            Naming::Local
        } else if self.entrypoints.export_bindings && module.exports_functions {
            Naming::Imported(module)
        } else {
            Naming::Refused
        };
        let mut attributes: Vec<(String, Flow)> = Vec::new();
        for attribute in &component.attributes {
            match attribute {
                Attribute::Value { name, value } => {
                    attributes.push((name.clone(), flow_of(value, &bound, sites, naming)?))
                }
                Attribute::Class { name, parts } => {
                    attributes.push((name.clone(), Flow::Class(items(parts, &bound, sites)?)));
                }
                Attribute::Rest => {
                    // What the rest does not hold: the keys destructured, or the variants split off.
                    let named: Vec<&str> = match &component.shape {
                        Shape::Destructured { keys, rest: true } => {
                            keys.iter().map(|(key, _)| key.as_str()).collect()
                        }
                        Shape::Split { keys } => keys.iter().map(String::as_str).collect(),
                        _ => return None,
                    };
                    for (name, flow) in &incoming {
                        if name != REF && !named.contains(&name.as_str()) {
                            attributes.push((name.clone(), flow.clone()));
                        }
                    }
                }
            }
        }
        // The last of a name is the one the element is given.
        let mut deduplicated: Vec<(String, Flow)> = Vec::new();
        for (name, flow) in attributes {
            deduplicated.retain(|(other, _)| *other != name);
            deduplicated.push((name, flow));
        }
        let mut children = false;
        if component.children {
            match bound("children") {
                Flow::Children => children = true,
                Flow::Lit(Lit::Undefined) => {}
                _ => return None,
            }
        }
        let mut attributes = Vec::new();
        for (name, flow) in deduplicated {
            if name == "children" {
                match flow {
                    Flow::Children => children = true,
                    Flow::Lit(Lit::Undefined) => {}
                    _ => return None,
                }
                continue;
            }
            attributes.push((name, flow));
        }
        let template = match &component.template {
            None => None,
            Some(nodes) => Some(held(nodes, &bound, sites, naming)?),
        };
        match &component.tag {
            Tag::Intrinsic(tag) => Some(Written {
                tag: tag.clone(),
                intrinsic: true,
                attributes,
                children,
                template,
            }),
            Tag::Named(local) => match self.target(module, local)? {
                Target::Component(nested, declaring, read) => {
                    dependencies.extend(read);
                    if children {
                        attributes.push(("children".into(), Flow::Children));
                    }
                    self.expand(
                        &nested,
                        &declaring,
                        attributes,
                        sites,
                        depth + 1,
                        dependencies,
                    )
                }
                // One the element's own module binds, which the element can name.
                Target::Opaque if module.consumer => Some(Written {
                    tag: local.clone(),
                    intrinsic: false,
                    attributes,
                    children,
                    template: None,
                }),
                Target::Opaque => None,
            },
        }
    }

    /// The class, as a `cx()` call the fold composes, at a span past the end of the module.
    fn class_call(
        &mut self,
        items: &[Item],
        scope: ScopeId,
        sites: &[Site<'a>],
        copies: &mut [u32],
        classed: &mut [bool],
    ) -> Option<FoldCall> {
        let scoping = self.facts.semantic.scoping();
        self.shadowed = shadowed_at(scoping, scope, self.helper_names);
        let mut conditions = CxConditions::default();
        let mut arguments = Vec::new();
        for item in items {
            arguments.extend(self.argument(item, sites, &mut conditions, copies, classed)?);
        }
        let conditions = conditions.decisive();
        if conditions.is_none() {
            forget_conditions(&mut arguments);
        }
        named_styles(&arguments, &mut self.named);
        Some(FoldCall {
            name: "cx".into(),
            kind: "cx".into(),
            span: self.synthetic(),
            slot: None,
            slot_end: None,
            shadowed_helpers: self.shadowed.clone(),
            raw: false,
            not_imported: false,
            callee_property: None,
            data: Vec::new(),
            exact: false,
            style_choice: None,
            refusal: None,
            unknown: None,
            argument_count: arguments.len() as u32,
            trailing_arguments_inert: true,
            selection: None,
            origin: None,
            binding: None,
            cx_arguments: arguments,
            conditions,
            value: None,
            guarded: false,
            statement_start: false,
            once: None,
        })
    }

    fn argument(
        &mut self,
        item: &Item,
        sites: &[Site<'a>],
        conditions: &mut CxConditions,
        copies: &mut [u32],
        classed: &mut [bool],
    ) -> Option<Vec<FoldCxArgument>> {
        Some(match item {
            Item::Style(style, _) => {
                // Once for the module, however many elements compose it: every element of one
                // component holds the style that component's module read.
                let key = Arc::as_ptr(style) as usize;
                let local = match self.style_names.get(&key) {
                    Some((_, local)) => local.clone(),
                    None => {
                        let local = format!("#inline{}", self.styles.len());
                        self.styles.push(FoldImportedStyle {
                            local: local.clone(),
                            element_reads: None,
                            once: None,
                            file_path: String::new(),
                            name: String::new(),
                            kind: style.kind.clone(),
                            callee: style.callee.clone(),
                            data: style.data.clone(),
                            dependencies: Vec::new(),
                        });
                        self.style_names.insert(key, (style.clone(), local.clone()));
                        local
                    }
                };
                let span = self.synthetic();
                vec![FoldCxArgument {
                    binding: Some(local),
                    written: Some(span),
                    ..cx_leaf(span, "binding")
                }]
            }
            Item::Literal(value) => {
                let span = self.synthetic();
                vec![FoldCxArgument {
                    value: Some(value.clone()),
                    written: Some(span),
                    ..cx_leaf(span, "string")
                }]
            }
            Item::Recipe(recipe, choices) => {
                let call = self.recipe_call(recipe, choices, sites, copies, classed);
                let span = call.span;
                self.recipe_calls.push(call);
                vec![FoldCxArgument {
                    written: Some(span),
                    ..cx_leaf(span, "expression")
                }]
            }
            Item::Site(index) => {
                copies[*index] += 1;
                let expression = sites[*index].expression?;
                // The element's own `cx()`, whose arguments compose with the component's.
                if let Expression::CallExpression(call) = unwrap(expression)
                    && self.composes(call)
                {
                    call.arguments
                        .iter()
                        .map(|argument| cx_argument(argument, self.scope, conditions))
                        .collect()
                } else {
                    vec![FoldCxArgument {
                        written: Some(self.utf16.span(expression.span())),
                        reads_bamboo: self.scope.holds_guarded_read(expression.span()),
                        ..cx_expression(expression, self.scope, conditions)
                    }]
                }
            }
            Item::When(test, value) => {
                let (text, condition) = self.condition(test, sites, copies, classed);
                let condition = conditions.record(condition);
                let value = self.value(value, sites, conditions, copies, classed)?;
                let span = self.synthetic();
                let test = self.synthetic();
                vec![FoldCxArgument {
                    test: Some(test),
                    test_text: Some(text),
                    condition,
                    elements: Some(vec![value]),
                    written: Some(span),
                    ..cx_leaf(span, "when")
                }]
            }
            Item::Choose(test, consequent, alternate) => {
                let (text, condition) = self.condition(test, sites, copies, classed);
                let condition = conditions.record(condition);
                let consequent = self.value(consequent, sites, conditions, copies, classed)?;
                let alternate = self.value(alternate, sites, conditions, copies, classed)?;
                let span = self.synthetic();
                let test = self.synthetic();
                vec![FoldCxArgument {
                    test: Some(test),
                    test_text: Some(text),
                    condition,
                    elements: Some(vec![consequent, alternate]),
                    written: Some(span),
                    ..cx_leaf(span, "choose")
                }]
            }
        })
    }

    /// A recipe call as the element's module makes it, at a span past its end: each variant the
    /// element decides selected by its literal, and each it passes an expression for by the
    /// expression, read where the class is, as a condition reads one.
    fn recipe_call(
        &mut self,
        recipe: &Arc<Recipe>,
        choices: &[(String, Choice)],
        sites: &[Site<'a>],
        copies: &mut [u32],
        classed: &mut [bool],
    ) -> FoldCall {
        let source = self.facts.source;
        let mut properties = Vec::new();
        for (key, choice) in choices {
            let property = match choice {
                // `cva` leaves out what is `undefined`, which selects the default.
                Choice::Lit(Lit::Undefined) => continue,
                Choice::Lit(value) => FoldSelectionProperty {
                    choice: None,
                    key: key.clone(),
                    shorthand: false,
                    literal: Some(value.json()),
                    text: value.source(),
                    inert: true,
                    resolved: Some(value.json()),
                    structured: false,
                },
                Choice::Read(read) => {
                    let (index, text) = match read {
                        Read::Site(index) => (*index, format!("({})", sites[*index].text(source))),
                        Read::Defaulted(index, default) => {
                            let value = sites[*index].text(source);
                            copies[*index] += 1;
                            (
                                *index,
                                format!(
                                    "(({value}) === void 0 ? {} : ({value}))",
                                    default.source()
                                ),
                            )
                        }
                    };
                    copies[index] += 1;
                    classed[index] = false;
                    let site = &sites[index];
                    FoldSelectionProperty {
                        choice: match read {
                            Read::Site(_) => site.expression.and_then(|expr| {
                                super::condition::variant_choice(
                                    expr,
                                    source,
                                    self.facts.semantic.scoping(),
                                )
                            }),
                            Read::Defaulted(..) => None,
                        },
                        key: key.clone(),
                        shorthand: false,
                        literal: None,
                        text,
                        inert: site.inert,
                        resolved: None,
                        structured: site.expression.is_some_and(|expression| {
                            matches!(
                                unwrap(expression),
                                Expression::ObjectExpression(_) | Expression::ArrayExpression(_)
                            )
                        }),
                    }
                }
            };
            properties.push(property);
        }
        FoldCall {
            name: self.recipe_local(recipe),
            kind: "recipe".into(),
            span: self.synthetic(),
            slot: None,
            slot_end: None,
            shadowed_helpers: self.shadowed.clone(),
            raw: false,
            not_imported: false,
            callee_property: None,
            data: Vec::new(),
            exact: false,
            style_choice: None,
            refusal: None,
            unknown: None,
            argument_count: 1,
            trailing_arguments_inert: true,
            selection: Some(FoldSelection {
                identifier: None,
                properties: Some(properties),
                unenumerable: false,
            }),
            origin: None,
            binding: None,
            cx_arguments: Vec::new(),
            conditions: None,
            value: None,
            guarded: false,
            statement_start: false,
            once: None,
        }
    }

    /// The name `recipe` is given among the module's imported recipes, once for the module.
    fn recipe_local(&mut self, recipe: &Arc<Recipe>) -> String {
        let key = Arc::as_ptr(recipe) as usize;
        if let Some((_, local)) = self.recipe_names.get(&key) {
            return local.clone();
        }
        let local = format!("#recipe{}", self.recipes.len());
        self.recipes.push(FoldImportedRecipe {
            local: local.clone(),
            file_path: recipe.file_path.clone(),
            name: recipe.name.clone(),
            config: recipe.config.clone(),
            dependencies: recipe.dependencies.clone(),
            config_recipe: recipe.config_recipe.clone(),
        });
        self.recipe_names
            .insert(key, (recipe.clone(), local.clone()));
        local
    }

    /// An answer of a condition: its one argument, or an array of them.
    fn value(
        &mut self,
        items: &[Item],
        sites: &[Site<'a>],
        conditions: &mut CxConditions,
        copies: &mut [u32],
        classed: &mut [bool],
    ) -> Option<FoldCxArgument> {
        let mut arguments = Vec::new();
        for item in items {
            arguments.extend(self.argument(item, sites, conditions, copies, classed)?);
        }
        let span = self.synthetic();
        Some(match arguments.len() {
            0 => cx_leaf(span, "ignored"),
            1 => arguments.pop()?,
            _ => FoldCxArgument {
                elements: Some(arguments),
                ..cx_leaf(span, "array")
            },
        })
    }

    /// A condition as the element asks it, and what it asks, each read of what the element
    /// passes counted as a copy of it.
    fn condition(
        &self,
        test: &Test<Read>,
        sites: &[Site<'a>],
        copies: &mut [u32],
        classed: &mut [bool],
    ) -> (String, FoldCondition) {
        let source = self.facts.source;
        let mut inert = true;
        let text = render(test, &mut |read| {
            let (index, text) = match read {
                Read::Site(index) => (*index, format!("({})", sites[*index].text(source))),
                Read::Defaulted(index, default) => {
                    let value = sites[*index].text(source);
                    copies[*index] += 1;
                    (
                        *index,
                        format!("(({value}) === void 0 ? {} : ({value}))", default.source()),
                    )
                }
            };
            copies[index] += 1;
            classed[index] = false;
            inert &= sites[index].inert;
            text
        });
        let mut negated = false;
        let mut asked = test;
        while let Test::Not(value) = asked {
            negated = !negated;
            asked = value;
        }
        let subject = |test: &Test<Read>| match test {
            Test::Leaf(Read::Site(index)) => sites[*index].plain.clone(),
            _ => None,
        };
        let condition = match asked {
            Test::Equal(left, right, inequality) => {
                let pair = match (&**left, &**right) {
                    (Test::Lit(value), other) | (other, Test::Lit(value)) => {
                        subject(other).map(|subject| (subject, value))
                    }
                    _ => None,
                };
                match pair {
                    Some((subject, value)) => FoldCondition {
                        inert,
                        subject: Some(subject),
                        literal: Some(value.key()),
                        literal_truthy: Some(value.truthy()),
                        negated: negated != *inequality,
                    },
                    None => FoldCondition {
                        inert,
                        subject: None,
                        literal: None,
                        literal_truthy: None,
                        negated,
                    },
                }
            }
            other => FoldCondition {
                inert,
                subject: subject(other),
                literal: None,
                literal_truthy: None,
                negated,
            },
        };
        (text, condition)
    }

    fn composes(&self, call: &CallExpression<'_>) -> bool {
        let scoping = self.facts.semantic.scoping();
        !is_raw_callee(&call.callee)
            && classify_callee(&call.callee, scoping, self.bindings, self.entrypoints)
                .is_some_and(|(kind, _, property)| kind == "cx" && property.is_none())
    }
}

/// What `component` reads for `key`, given `incoming`: what is passed, or its default where
/// that is `undefined`, as destructuring gives it.
fn bound(
    component: &Component,
    incoming: &[(String, Flow)],
    key: &str,
    sites: &[Site<'_>],
) -> Flow {
    let flow = incoming
        .iter()
        .rev()
        .find(|(name, _)| name == key)
        .map(|(_, flow)| flow.clone());
    let default = match &component.shape {
        Shape::Destructured { keys, .. } => keys
            .iter()
            .find(|(name, _)| name == key)
            .and_then(|(_, default)| default.clone()),
        Shape::None | Shape::Object | Shape::Split { .. } => None,
    };
    match (flow, default) {
        (None, Some(default)) | (Some(Flow::Lit(Lit::Undefined)), Some(default)) => {
            Flow::Lit(default)
        }
        (None, None) => Flow::Lit(Lit::Undefined),
        (Some(Flow::Site(index)), Some(default)) => match &sites[index].lit {
            Some(Lit::Undefined) => Flow::Lit(default),
            Some(_) => Flow::Site(index),
            None if sites[index].entity => Flow::Site(index),
            None => Flow::Defaulted(index, default),
        },
        // `undefined`, where it answers that, gives the default.
        (Some(Flow::Test(test)), Some(default)) => Flow::Test(
            Test::Choice(
                Box::new(Test::Equal(
                    Box::new(test.clone()),
                    Box::new(Test::Lit(Lit::Undefined)),
                    false,
                )),
                Box::new(Test::Lit(default)),
                Box::new(test),
            )
            .simplified(),
        ),
        (Some(flow), _) => flow,
    }
}

/// Whether Solid's compiled code might read something `flow` holds reactively, where the element
/// holds what `children` says of it.
fn reactive(flow: &Flow, sites: &[Site<'_>], children: bool) -> bool {
    match flow {
        Flow::Site(index) | Flow::Defaulted(index, _) => sites[*index].reactive,
        Flow::Test(test) => test_reactive(test, sites),
        Flow::Class(items) => items_reactive(items, sites),
        Flow::Children => children,
        Flow::Lit(_) | Flow::Text(_) | Flow::Binding(_) | Flow::Export { .. } => false,
    }
}

fn read_reactive(read: &Read, sites: &[Site<'_>]) -> bool {
    match read {
        Read::Site(index) | Read::Defaulted(index, _) => sites[*index].reactive,
    }
}

fn test_reactive(test: &Test<Read>, sites: &[Site<'_>]) -> bool {
    match test {
        Test::Lit(_) => false,
        Test::Leaf(read) => read_reactive(read, sites),
        Test::Not(value) => test_reactive(value, sites),
        Test::Equal(left, right, _) | Test::Logical(_, left, right) => {
            test_reactive(left, sites) || test_reactive(right, sites)
        }
        Test::Choice(test, consequent, alternate) => {
            test_reactive(test, sites)
                || test_reactive(consequent, sites)
                || test_reactive(alternate, sites)
        }
    }
}

fn items_reactive(items: &[Item], sites: &[Site<'_>]) -> bool {
    items.iter().any(|item| match item {
        Item::Style(..) | Item::Literal(_) => false,
        Item::Site(index) => sites[*index].reactive,
        Item::When(test, value) => test_reactive(test, sites) || items_reactive(value, sites),
        Item::Choose(test, consequent, alternate) => {
            test_reactive(test, sites)
                || items_reactive(consequent, sites)
                || items_reactive(alternate, sites)
        }
        Item::Recipe(_, choices) => choices.iter().any(|(_, choice)| match choice {
            Choice::Lit(_) => false,
            Choice::Read(read) => read_reactive(read, sites),
        }),
    })
}

/// A component's class parts, with what each prop is bound to in their place.
fn items(parts: &[Part], bound: &dyn Fn(&str) -> Flow, sites: &[Site<'_>]) -> Option<Vec<Item>> {
    let mut out = Vec::new();
    for part in parts {
        match part {
            Part::Style(style, read) => out.push(Item::Style(style.clone(), read.clone())),
            Part::Literal(value) => out.push(Item::Literal(value.clone())),
            Part::Prop(key) => match bound(key) {
                Flow::Site(index) => match &sites[index].lit {
                    Some(Lit::Str(value)) if !value.is_empty() => {
                        out.push(Item::Literal(value.clone()));
                    }
                    Some(_) => {}
                    None if sites[index].entity => return None,
                    None => out.push(Item::Site(index)),
                },
                Flow::Class(items) => out.extend(items),
                Flow::Lit(Lit::Str(value)) if !value.is_empty() => out.push(Item::Literal(value)),
                Flow::Lit(_) => {}
                Flow::Text(_)
                | Flow::Children
                | Flow::Defaulted(..)
                | Flow::Test(_)
                | Flow::Binding(_)
                | Flow::Export { .. } => return None,
            },
            Part::When(test, value) => {
                let value = items(value, bound, sites)?;
                match substitute(test, bound, sites)?.simplified() {
                    Test::Lit(answer) => {
                        if answer.truthy() {
                            out.extend(value);
                        }
                    }
                    test if !value.is_empty() => out.push(Item::When(test, value)),
                    _ => {}
                }
            }
            Part::Recipe(recipe, picks) => {
                let mut choices = Vec::new();
                for (key, pick) in picks {
                    let choice = match pick {
                        Pick::Lit(value) => Choice::Lit(value.clone()),
                        Pick::Prop(prop) => match bound(prop) {
                            Flow::Lit(value) => Choice::Lit(value),
                            Flow::Site(index) => match &sites[index].lit {
                                Some(value) => Choice::Lit(value.clone()),
                                None if sites[index].entity => return None,
                                None => Choice::Read(Read::Site(index)),
                            },
                            Flow::Defaulted(index, default) => {
                                Choice::Read(Read::Defaulted(index, default))
                            }
                            Flow::Text(_)
                            | Flow::Class(_)
                            | Flow::Children
                            | Flow::Test(_)
                            | Flow::Binding(_)
                            | Flow::Export { .. } => return None,
                        },
                    };
                    choices.push((key.clone(), choice));
                }
                out.push(Item::Recipe(recipe.clone(), choices));
            }
            Part::Choose(test, consequent, alternate) => {
                let consequent = items(consequent, bound, sites)?;
                let alternate = items(alternate, bound, sites)?;
                match substitute(test, bound, sites)?.simplified() {
                    Test::Lit(answer) => out.extend(if answer.truthy() {
                        consequent
                    } else {
                        alternate
                    }),
                    test => out.push(Item::Choose(test, consequent, alternate)),
                }
            }
        }
    }
    Some(out)
}

fn substitute(
    test: &Test<String>,
    bound: &dyn Fn(&str) -> Flow,
    sites: &[Site<'_>],
) -> Option<Test<Read>> {
    let inner = |test: &Test<String>| substitute(test, bound, sites).map(Box::new);
    Some(match test {
        Test::Lit(value) => Test::Lit(value.clone()),
        Test::Leaf(key) => match bound(key) {
            Flow::Lit(value) => Test::Lit(value),
            Flow::Site(index) => match &sites[index].lit {
                Some(value) => Test::Lit(value.clone()),
                None if sites[index].entity => return None,
                None => Test::Leaf(Read::Site(index)),
            },
            Flow::Defaulted(index, default) => Test::Leaf(Read::Defaulted(index, default)),
            Flow::Test(test) => test,
            Flow::Text(_)
            | Flow::Class(_)
            | Flow::Children
            | Flow::Binding(_)
            | Flow::Export { .. } => return None,
        },
        Test::Not(value) => Test::Not(inner(value)?),
        Test::Equal(left, right, negated) => Test::Equal(inner(left)?, inner(right)?, *negated),
        Test::Logical(operator, left, right) => {
            Test::Logical(*operator, inner(left)?, inner(right)?)
        }
        Test::Choice(test, consequent, alternate) => {
            Test::Choice(inner(test)?, inner(consequent)?, inner(alternate)?)
        }
    })
}

/// A condition as code, every operand parenthesized.
fn render(test: &Test<Read>, leaf: &mut dyn FnMut(&Read) -> String) -> String {
    match test {
        Test::Lit(value) => value.source(),
        Test::Leaf(read) => leaf(read),
        Test::Not(value) => format!("!({})", render(value, leaf)),
        Test::Equal(left, right, negated) => {
            let left = render(left, leaf);
            let right = render(right, leaf);
            format!(
                "({left}) {} ({right})",
                if *negated { "!==" } else { "===" }
            )
        }
        Test::Logical(operator, left, right) => {
            let left = render(left, leaf);
            let right = render(right, leaf);
            format!("({left}) {} ({right})", operator.as_str())
        }
        Test::Choice(test, consequent, alternate) => {
            let test = render(test, leaf);
            let consequent = render(consequent, leaf);
            let alternate = render(alternate, leaf);
            format!("({test}) ? ({consequent}) : ({alternate})")
        }
    }
}

/// An attribute written with a literal value: a string as JSX writes one where nothing in it means
/// something else there, and as a JavaScript string where it does.
fn literal_attribute(name: &str, value: &Lit) -> String {
    match value {
        Lit::Bool(true) => name.to_string(),
        Lit::Str(text)
            if !text.chars().any(|character| {
                matches!(
                    character,
                    '"' | '&' | '\\' | '{' | '}' | '<' | '>' | '\n' | '\r'
                )
            }) =>
        {
            format!("{name}=\"{text}\"")
        }
        _ => format!("{name}={{{}}}", value.source()),
    }
}
