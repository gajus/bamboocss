//! How many times a page runs each function of a project, for the compiler to write a class string
//! that one element of a page carries as its atoms rather than as one compound class.
//!
//! A compound class saves each element carrying it the names of its atoms, and costs the stylesheet
//! a selector beside each of them, in a sheet every page loads. Where one element of a page carries
//! the class string, the sheet pays for what one element saves.
//!
//! What runs a function is read off the project's modules. A JSX element naming it renders it and a
//! call calls it, each once for every run of the code they are in, and many times in a loop or in a
//! list's callback. Sites that cannot run together, the arms of a condition or two `return`s, run
//! it as often as the one that runs it most. A function handed over as a value, to a prop or into
//! an object, runs whenever whoever was handed it runs it, which the build cannot count. What
//! nothing in the project renders, calls or hands over runs once: a page a framework renders, a
//! module's top level. Each of those roots is walked on its own, as a page of its own, so a header
//! every page renders once runs once.
//!
//! A count only decides how a class string is written, never which styles an element gets: the
//! atoms and the compound standing for them have rules in the same sublayers. A count that is wrong
//! costs bytes, in the sheet or in the page.

use std::{
    cell::RefCell,
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
};

use oxc_allocator::Allocator;
use oxc_ast::{
    AstKind,
    ast::{
        Argument, BindingPattern, CallExpression, Declaration, ExportDefaultDeclarationKind,
        Expression, FormalParameters, ImportDeclarationSpecifier, ImportExpression,
        JSXAttributeName, JSXAttributeValue, ModuleExportName, ObjectPropertyKind, PropertyKey,
        Statement,
    },
};
use oxc_semantic::{AstNodes, NodeId, Scoping, SemanticBuilder};
use oxc_span::GetSpan;
use oxc_syntax::symbol::SymbolId;

use crate::{
    cache::SharedCache,
    evaluator::{
        collect_package_targets, content_hash, normalize_path, package_mapping, path_candidates,
        path_mapping_priority, wildcard_match,
    },
};

/// How many times something runs in one view of a page, counted to two, and whether it may also
/// run where nothing the build reads counts it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct Count {
    n: u8,
    unknown: bool,
}

impl Count {
    const NONE: Self = Self {
        n: 0,
        unknown: false,
    };
    const ONCE: Self = Self {
        n: 1,
        unknown: false,
    };
    pub(crate) const UNKNOWN: Self = Self {
        n: 0,
        unknown: true,
    };

    fn plus(self, other: Self) -> Self {
        Self {
            n: (self.n + other.n).min(2),
            unknown: self.unknown || other.unknown,
        }
    }

    /// What a site of `weight` runs, in code that runs this many times.
    fn times(self, weight: Weight) -> Self {
        match weight {
            Weight::Once => self,
            Weight::Many => Self {
                n: if self.n > 0 { 2 } else { 0 },
                unknown: self.unknown,
            },
            Weight::Unknown => Self {
                n: 0,
                unknown: self.n > 0 || self.unknown,
            },
        }
    }

    /// At most once, and nowhere the build cannot count.
    pub(crate) fn at_most_once(self) -> bool {
        self.n <= 1 && !self.unknown
    }
}

/// How many times one site runs what it names, for each run of the code it is in.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
enum Weight {
    Once,
    /// In a loop or a list's callback, or at several sites that can run together.
    Many,
    /// Whenever the code it was handed to runs it.
    Unknown,
}

/// The methods of an array, and of the iterators a component lists from, that run their first
/// argument for each item.
const LIST_METHODS: [&str; 14] = [
    "every",
    "filter",
    "find",
    "findIndex",
    "findLast",
    "findLastIndex",
    "flatMap",
    "forEach",
    "map",
    "reduce",
    "reduceRight",
    "some",
    "sort",
    "toSorted",
];

/// The hooks that run their first argument at most once for each run of the component calling
/// them. `useCallback` is not one: it hands the function to whoever calls it.
const RENDER_HOOKS: [&str; 5] = [
    "startTransition",
    "useEffect",
    "useInsertionEffect",
    "useLayoutEffect",
    "useMemo",
];

/// What a component is wrapped in and stays the component: `memo(Card)` renders what `Card` does,
/// wherever the wrapper is rendered.
const COMPONENT_WRAPPERS: [&str; 3] = ["forwardRef", "memo", "observer"];

/// What loads a module's component for an element to render: `lazy(() => import('./Card'))`.
const LOADERS: [&str; 3] = ["dynamic", "lazy", "loadable"];

/// What calls a component to render it, as compiled JSX does: `jsx(Card, props)`.
const ELEMENT_FACTORIES: [&str; 7] = [
    "_jsx",
    "_jsxs",
    "createElement",
    "h",
    "jsx",
    "jsxDEV",
    "jsxs",
];

fn unwrap<'e, 'a>(mut expression: &'e Expression<'a>) -> &'e Expression<'a> {
    loop {
        expression = match expression {
            Expression::ParenthesizedExpression(value) => &value.expression,
            Expression::TSAsExpression(value) => &value.expression,
            Expression::TSSatisfiesExpression(value) => &value.expression,
            Expression::TSTypeAssertion(value) => &value.expression,
            Expression::TSNonNullExpression(value) => &value.expression,
            Expression::TSInstantiationExpression(value) => &value.expression,
            _ => return expression,
        };
    }
}

fn is_wrapper(kind: AstKind<'_>) -> bool {
    matches!(
        kind,
        AstKind::ParenthesizedExpression(_)
            | AstKind::TSAsExpression(_)
            | AstKind::TSSatisfiesExpression(_)
            | AstKind::TSTypeAssertion(_)
            | AstKind::TSNonNullExpression(_)
            | AstKind::TSInstantiationExpression(_)
    )
}

/// The name a call's callee goes by: `memo` for `memo(…)` and `React.memo(…)`.
fn callee_name<'a>(call: &CallExpression<'a>) -> Option<&'a str> {
    match unwrap(&call.callee) {
        Expression::Identifier(identifier) => Some(identifier.name.as_str()),
        Expression::StaticMemberExpression(member) => Some(member.property.name.as_str()),
        _ => None,
    }
}

/// `Children`, or `React.Children`.
fn is_children(expression: &Expression<'_>) -> bool {
    match unwrap(expression) {
        Expression::Identifier(identifier) => identifier.name == "Children",
        Expression::StaticMemberExpression(member) => member.property.name == "Children",
        _ => false,
    }
}

/// Whether the function at `function` runs where it is written, as part of the code around it:
/// called there, or the callback of a list's method or of a hook that runs it as the component
/// renders. `Some(true)` where it runs once for each item.
fn in_place(nodes: &AstNodes<'_>, function: NodeId) -> Option<bool> {
    let mut child = function;
    let mut parent = nodes.parent_id(child);
    while is_wrapper(nodes.kind(parent)) {
        child = parent;
        parent = nodes.parent_id(child);
    }
    let AstKind::CallExpression(call) = nodes.kind(parent) else {
        return None;
    };
    let span = nodes.kind(child).span();
    if call.callee.span() == span {
        return Some(false);
    }
    let index = call
        .arguments
        .iter()
        .position(|argument| argument.span() == span)?;
    match unwrap(&call.callee) {
        Expression::StaticMemberExpression(member) => {
            let method = member.property.name.as_str();
            if index == 0 && LIST_METHODS.contains(&method) {
                return Some(true);
            }
            if index == 1 && matches!(method, "map" | "forEach") && is_children(&member.object) {
                return Some(true);
            }
            if index == 1
                && method == "from"
                && matches!(unwrap(&member.object), Expression::Identifier(array) if array.name == "Array")
            {
                return Some(true);
            }
            (index == 0 && RENDER_HOOKS.contains(&method)).then_some(false)
        }
        Expression::Identifier(identifier) => {
            (index == 0 && RENDER_HOOKS.contains(&identifier.name.as_str())).then_some(false)
        }
        _ => None,
    }
}

/// The code a node runs in: the function a run of which runs it, `None` at a module's top level,
/// and whether it runs many times in each run, in a loop or a list's callback.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Context {
    pub(crate) function: Option<NodeId>,
    pub(crate) repeat: bool,
}

pub(crate) fn context_of(nodes: &AstNodes<'_>, node: NodeId) -> Context {
    let mut repeat = false;
    let mut current = node;
    loop {
        let parent = nodes.parent_id(current);
        if parent == current {
            return Context {
                function: None,
                repeat,
            };
        }
        let span = nodes.kind(current).span();
        match nodes.kind(parent) {
            AstKind::ForStatement(statement) => repeat |= statement.body.span() == span,
            AstKind::ForInStatement(statement) => repeat |= statement.body.span() == span,
            AstKind::ForOfStatement(statement) => repeat |= statement.body.span() == span,
            AstKind::WhileStatement(statement) => repeat |= statement.body.span() == span,
            AstKind::DoWhileStatement(statement) => repeat |= statement.body.span() == span,
            AstKind::Function(_) | AstKind::ArrowFunctionExpression(_) => {
                match in_place(nodes, parent) {
                    Some(many) => repeat |= many,
                    None => {
                        return Context {
                            function: Some(parent),
                            repeat,
                        };
                    }
                }
            }
            AstKind::Program(_) => {
                return Context {
                    function: None,
                    repeat,
                };
            }
            _ => {}
        }
        current = parent;
    }
}

/// The function a node is in, run in place or not.
fn enclosing_function(nodes: &AstNodes<'_>, node: NodeId) -> Option<NodeId> {
    nodes.ancestor_ids(node).find(|&id| {
        matches!(
            nodes.kind(id),
            AstKind::Function(_) | AstKind::ArrowFunctionExpression(_)
        )
    })
}

/// A branch point and the branch taken there.
type Branch = (NodeId, u32);

/// The branches `node` lies in within a run of `function`, outermost first: a condition's arm, a
/// `switch` case, and first the `return` it leaves by, beside which no other `return` runs.
fn branch_path(nodes: &AstNodes<'_>, node: NodeId, function: Option<NodeId>) -> Vec<Branch> {
    let mut path = Vec::new();
    let mut exit = None;
    let mut current = node;
    loop {
        let parent = nodes.parent_id(current);
        if parent == current || Some(parent) == function {
            break;
        }
        let span = nodes.kind(current).span();
        match nodes.kind(parent) {
            AstKind::IfStatement(statement) => {
                if statement.consequent.span() == span {
                    path.push((parent, 0));
                } else if statement
                    .alternate
                    .as_ref()
                    .is_some_and(|alternate| alternate.span() == span)
                {
                    path.push((parent, 1));
                }
            }
            AstKind::ConditionalExpression(conditional) => {
                if conditional.consequent.span() == span {
                    path.push((parent, 0));
                } else if conditional.alternate.span() == span {
                    path.push((parent, 1));
                }
            }
            AstKind::SwitchCase(case) => {
                if case.test.as_ref().is_none_or(|test| test.span() != span) {
                    let switch = nodes.parent_id(parent);
                    if let AstKind::SwitchStatement(statement) = nodes.kind(switch)
                        && let Some(index) = statement
                            .cases
                            .iter()
                            .position(|other| other.span == case.span)
                    {
                        path.push((switch, u32::try_from(index).unwrap_or(u32::MAX)));
                    }
                }
            }
            AstKind::ReturnStatement(_)
                if function.is_some() && enclosing_function(nodes, parent) == function =>
            {
                exit = Some(parent);
            }
            _ => {}
        }
        current = parent;
    }
    path.reverse();
    if let (Some(exit), Some(function)) = (exit, function) {
        path.insert(
            0,
            (function, u32::try_from(exit.index()).unwrap_or(u32::MAX)),
        );
    }
    path
}

/// How many of the sites `paths` lead to one run reaches together, counted to two: a branch point
/// gives the most any one of its branches holds.
fn alternatives(paths: &[&[Branch]]) -> u8 {
    let mut count = 0u8;
    let mut rest: Vec<&[Branch]> = Vec::new();
    for &path in paths {
        if path.is_empty() {
            count = count.saturating_add(1);
        } else {
            rest.push(path);
        }
    }
    rest.sort_by_key(|path| path[0]);
    let mut index = 0;
    while index < rest.len() {
        let point = rest[index][0].0;
        let mut most = 0u8;
        while index < rest.len() && rest[index][0].0 == point {
            let branch = rest[index][0];
            let start = index;
            while index < rest.len() && rest[index][0] == branch {
                index += 1;
            }
            let tails: Vec<&[Branch]> = rest[start..index].iter().map(|path| &path[1..]).collect();
            most = most.max(alternatives(&tails));
        }
        count = count.saturating_add(most);
    }
    count.min(2)
}

/// What a site names that runs: a function of the module, an export of another, or every export of
/// another, handed over as a namespace or loaded where the build does not follow what is read of it.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
enum Target {
    Function(u32),
    Import(u32, String),
    /// An export of a module a loader loads, `lazy(() => import('./Page'))`: a page of its own.
    Lazy(u32, String),
    Module(u32),
}

/// What one module tells the graph.
#[derive(Default)]
pub(crate) struct ModuleFacts {
    hash: u64,
    /// The start of each function the graph counts the runs of, by its index.
    functions: Vec<u32>,
    /// The specifiers the module names, by their index.
    specifiers: Vec<String>,
    /// From the function a site is in, by its index, `None` at the top level, to what the site
    /// names, with how many times a run of it runs that.
    edges: Vec<(Option<u32>, Target, Weight)>,
    /// Each export that may be a function.
    exports: Vec<(String, Target)>,
    /// The modules `export *` re-exports every export of, by the specifier's index.
    stars: Vec<u32>,
    /// How many elements' classes each function writes, at the top level first, then by index.
    sites: Vec<u32>,
}

/// How a module-scope or local binding's value is read: what it stands for.
enum Value {
    Function(NodeId),
    Alias(SymbolId),
    Loaded(u32, String),
    Other,
}

/// How one read of a binding runs what it stands for.
enum Use {
    /// Rendered or called at the node, `Many` times where a list runs it.
    Site(NodeId, Weight),
    /// `ns.Card` or `<ns.Card>`: an export of the namespace, used as the member's node is.
    Member(NodeId, String),
    /// Bound to another name, or exported, which the graph follows on its own.
    Passed,
    /// Read without running it: `Card.displayName`.
    Read,
}

struct Collector<'s, 'a> {
    nodes: &'s AstNodes<'a>,
    scoping: &'s Scoping,
    facts: ModuleFacts,
    index_of: HashMap<NodeId, u32>,
    specifier_index: HashMap<String, u32>,
    bindings: HashMap<SymbolId, Target>,
    /// `import()` expressions a loader binds a component of, which therefore hand nothing over.
    loaded: HashSet<NodeId>,
    /// Once-per-run sites, by the code they are in and what they name, with each one's branches.
    pending: HashMap<(Option<u32>, Target), Vec<Vec<Branch>>>,
}

impl<'s, 'a> Collector<'s, 'a> {
    fn specifier(&mut self, value: &str) -> u32 {
        if let Some(&index) = self.specifier_index.get(value) {
            return index;
        }
        let index = u32::try_from(self.facts.specifiers.len()).unwrap_or(u32::MAX);
        self.facts.specifiers.push(value.to_string());
        self.specifier_index.insert(value.to_string(), index);
        index
    }

    fn symbol_of(&self, expression: &Expression<'_>) -> Option<SymbolId> {
        let Expression::Identifier(identifier) = unwrap(expression) else {
            return None;
        };
        self.scoping
            .get_reference(identifier.reference_id.get()?)
            .symbol_id()
    }

    /// What a binding's initializer stands for, through the wrappers a component keeps.
    fn value_of(&mut self, expression: &Expression<'a>) -> Value {
        let mut expression = unwrap(expression);
        while let Expression::CallExpression(call) = expression
            && callee_name(call).is_some_and(|name| COMPONENT_WRAPPERS.contains(&name))
            && let Some(argument) = call.arguments.first().and_then(|a| a.as_expression())
        {
            expression = unwrap(argument);
        }
        match expression {
            Expression::FunctionExpression(function) => Value::Function(function.node_id.get()),
            Expression::ArrowFunctionExpression(arrow) => Value::Function(arrow.node_id.get()),
            Expression::Identifier(_) => self
                .symbol_of(expression)
                .map_or(Value::Other, Value::Alias),
            Expression::CallExpression(call) => self.loaded_by(call).unwrap_or(Value::Other),
            _ => Value::Other,
        }
    }

    /// `lazy(() => import('./Card'))`: the module a loader loads, and which of its exports it renders.
    fn loaded_by(&mut self, call: &CallExpression<'a>) -> Option<Value> {
        if !callee_name(call).is_some_and(|name| LOADERS.contains(&name)) {
            return None;
        }
        let mut names = Vec::new();
        let mut loads = returned(call.arguments.first()?.as_expression()?, None, &mut names)?;
        // loadable-components names the export a module renders in its options:
        // `loadable(() => import('./Card'), { resolveComponent: (m) => m.Card })`.
        if let Some(Argument::ObjectExpression(options)) = call.arguments.get(1)
            && let Some(resolve) = options.properties.iter().find_map(|property| match property {
                ObjectPropertyKind::ObjectProperty(property)
                    if matches!(&property.key, PropertyKey::StaticIdentifier(key) if key.name == "resolveComponent") =>
                {
                    Some(&property.value)
                }
                _ => None,
            })
        {
            let Loads::Module(import) = loads else {
                return None;
            };
            loads = returned(resolve, Some(Loads::Module(import)), &mut names)?;
        }
        let (import, name) = match loads {
            Loads::Module(import) => (import, "default"),
            Loads::Export(import, name) => (import, name),
        };
        let Expression::StringLiteral(source) = unwrap(&import.source) else {
            return None;
        };
        let specifier = self.specifier(source.value.as_str());
        self.loaded.insert(import.node_id.get());
        Some(Value::Loaded(specifier, name.to_string()))
    }

    fn bind(&mut self, symbol: Option<SymbolId>, target: Target) {
        if let Some(symbol) = symbol {
            self.bindings.insert(symbol, target);
        }
    }

    /// Whether a function is bound to a name or exported, so that what reads the name runs it,
    /// rather than handed to whatever the code around it hands it to.
    fn bound(&self, function: NodeId) -> bool {
        if let AstKind::Function(declared) = self.nodes.kind(function)
            && declared.is_declaration()
        {
            return true;
        }
        let mut child = function;
        loop {
            let parent = self.nodes.parent_id(child);
            match self.nodes.kind(parent) {
                kind if is_wrapper(kind) => {}
                AstKind::CallExpression(call)
                    if callee_name(call).is_some_and(|name| COMPONENT_WRAPPERS.contains(&name))
                        && call.arguments.first().is_some_and(|argument| {
                            argument.span() == self.nodes.kind(child).span()
                        }) => {}
                AstKind::VariableDeclarator(declarator) => {
                    return matches!(declarator.id, BindingPattern::BindingIdentifier(_))
                        && declarator
                            .init
                            .as_ref()
                            .is_some_and(|init| init.span() == self.nodes.kind(child).span());
                }
                AstKind::ExportDefaultDeclaration(_) => return true,
                _ => return false,
            }
            child = parent;
        }
    }

    /// How the read at `node` uses what it reads.
    fn use_at(&self, node: NodeId) -> Use {
        let nodes = self.nodes;
        let mut child = node;
        let mut parent = nodes.parent_id(child);
        while is_wrapper(nodes.kind(parent)) {
            child = parent;
            parent = nodes.parent_id(child);
        }
        let span = nodes.kind(child).span();
        match nodes.kind(parent) {
            AstKind::JSXOpeningElement(_) => Use::Site(parent, Weight::Once),
            AstKind::JSXClosingElement(_) => Use::Read,
            AstKind::JSXMemberExpression(member) => {
                Use::Member(parent, member.property.name.to_string())
            }
            AstKind::CallExpression(call) if call.callee.span() == span => {
                Use::Site(parent, Weight::Once)
            }
            AstKind::CallExpression(call) => {
                let Some(index) = call
                    .arguments
                    .iter()
                    .position(|argument| argument.span() == span)
                else {
                    return Use::Site(parent, Weight::Unknown);
                };
                match unwrap(&call.callee) {
                    Expression::StaticMemberExpression(member) => {
                        let method = member.property.name.as_str();
                        if (index == 0 && LIST_METHODS.contains(&method))
                            || (index == 1
                                && matches!(method, "map" | "forEach")
                                && is_children(&member.object))
                            || (index == 1
                                && method == "from"
                                && matches!(unwrap(&member.object), Expression::Identifier(array) if array.name == "Array"))
                        {
                            return Use::Site(parent, Weight::Many);
                        }
                    }
                    Expression::Identifier(_) => {}
                    _ => return Use::Site(parent, Weight::Unknown),
                }
                let name = callee_name(call).unwrap_or_default();
                if index == 0 && ELEMENT_FACTORIES.contains(&name) {
                    return Use::Site(parent, Weight::Once);
                }
                if index == 0 && COMPONENT_WRAPPERS.contains(&name) && self.bound_wrapper(parent) {
                    return Use::Passed;
                }
                Use::Site(parent, Weight::Unknown)
            }
            AstKind::StaticMemberExpression(member) if member.object.span() == span => {
                match member.property.name.as_str() {
                    "call" | "apply" => match nodes.parent_kind(parent) {
                        AstKind::CallExpression(call) if call.callee.span() == member.span => {
                            Use::Site(nodes.parent_id(parent), Weight::Once)
                        }
                        _ => Use::Site(parent, Weight::Unknown),
                    },
                    "bind" => Use::Site(parent, Weight::Unknown),
                    _ => Use::Member(parent, member.property.name.to_string()),
                }
            }
            AstKind::VariableDeclarator(declarator)
                if declarator
                    .init
                    .as_ref()
                    .is_some_and(|init| init.span() == span)
                    && matches!(declarator.id, BindingPattern::BindingIdentifier(_)) =>
            {
                Use::Passed
            }
            AstKind::ExportDefaultDeclaration(_) | AstKind::ExportSpecifier(_) => Use::Passed,
            _ => Use::Site(parent, Weight::Unknown),
        }
    }

    /// Whether a `memo(Card)` call is bound to a name or exported, so that it stands for `Card`.
    fn bound_wrapper(&self, call: NodeId) -> bool {
        let mut child = call;
        loop {
            let parent = self.nodes.parent_id(child);
            match self.nodes.kind(parent) {
                kind if is_wrapper(kind) => {}
                AstKind::CallExpression(outer)
                    if callee_name(outer)
                        .is_some_and(|name| COMPONENT_WRAPPERS.contains(&name)) => {}
                AstKind::VariableDeclarator(declarator) => {
                    return matches!(declarator.id, BindingPattern::BindingIdentifier(_));
                }
                AstKind::ExportDefaultDeclaration(_) => return true,
                _ => return false,
            }
            child = parent;
        }
    }

    /// The function a site runs in, by its index, `None` at the top level.
    fn from(&self, context: Context) -> Option<Option<u32>> {
        match context.function {
            None => Some(None),
            Some(function) => self.index_of.get(&function).map(|&index| Some(index)),
        }
    }

    /// Note a site naming `target`.
    fn site(&mut self, node: NodeId, weight: Weight, target: Target) {
        let context = context_of(self.nodes, node);
        let Some(from) = self.from(context) else {
            return;
        };
        let weight = match (weight, context.repeat) {
            (Weight::Unknown, _) => Weight::Unknown,
            (Weight::Once, false) => {
                let path = branch_path(self.nodes, node, context.function);
                self.pending.entry((from, target)).or_default().push(path);
                return;
            }
            _ => Weight::Many,
        };
        self.facts.edges.push((from, target, weight));
    }

    /// Every read of a binding standing for `target`.
    fn reads(&mut self, symbol: SymbolId, target: &Target) {
        let references: Vec<NodeId> = self
            .scoping
            .get_resolved_references(symbol)
            .filter(|reference| {
                let flags = reference.flags();
                flags.is_value() && !flags.is_value_as_type()
            })
            .map(|reference| reference.node_id())
            .collect();
        for node in references {
            self.read(node, target.clone());
        }
    }

    fn read(&mut self, node: NodeId, target: Target) {
        match (self.use_at(node), &target) {
            (Use::Passed | Use::Read, _) => {}
            (Use::Member(member, name), Target::Module(specifier)) => {
                let target = Target::Import(*specifier, name);
                self.read(member, target);
            }
            (Use::Member(..), _) => {}
            (Use::Site(site, weight), Target::Module(_)) => {
                // A namespace used whole: every export may run, as often as whoever runs it.
                let _ = weight;
                self.site(site, Weight::Unknown, target);
            }
            (Use::Site(site, weight), _) => self.site(site, weight, target),
        }
    }
}

/// What an expression of a loader's function stands for: the module an `import()` loads, or one
/// export of it.
#[derive(Clone, Copy)]
enum Loads<'b, 'a> {
    Module(&'b ImportExpression<'a>),
    Export(&'b ImportExpression<'a>, &'a str),
}

/// The names a loader's function binds to what it loads, the innermost last.
type LoadNames<'b, 'a> = Vec<(&'a str, Loads<'b, 'a>)>;

/// What a loader's function, or a callback of it, resolves to, its first parameter standing for
/// `argument`. A body may bind names and run statements before it returns, so long as nothing
/// chooses between returns: `const { Card } = await import('./Card'); return { default: Card }`.
fn returned<'b, 'a>(
    function: &'b Expression<'a>,
    argument: Option<Loads<'b, 'a>>,
    names: &mut LoadNames<'b, 'a>,
) -> Option<Loads<'b, 'a>> {
    let (params, expression, statements): (
        &'b FormalParameters<'a>,
        Option<&'b Expression<'a>>,
        &'b [Statement<'a>],
    ) = match unwrap(function) {
        Expression::ArrowFunctionExpression(arrow) => match arrow.get_function_body() {
            Some(body) => (&arrow.params, None, &body.statements),
            None => (&arrow.params, arrow.get_expression(), &[]),
        },
        Expression::FunctionExpression(function) => {
            (&function.params, None, &function.body.as_ref()?.statements)
        }
        _ => return None,
    };
    if let Some(argument) = argument {
        bind_pattern(&params.items.first()?.pattern, argument, names)?;
    }
    if let Some(expression) = expression {
        return stands_for(expression, names);
    }
    for statement in statements {
        match statement {
            Statement::VariableDeclaration(declaration) => {
                for declarator in &declaration.declarations {
                    if let Some(loads) = declarator
                        .init
                        .as_ref()
                        .and_then(|init| stands_for(init, names))
                    {
                        bind_pattern(&declarator.id, loads, names);
                    }
                }
            }
            Statement::ExpressionStatement(_) => {}
            Statement::ReturnStatement(statement) => {
                return stands_for(statement.argument.as_ref()?, names);
            }
            _ => return None,
        }
    }
    None
}

/// What an expression of a loader's function stands for: `import('./Card')` and what awaiting it
/// gives the module, `module.Card` an export, and so does `{ default: module.Card }`, the object
/// React's `lazy` reads the component off. `.then(callback)` on the module gives what the callback
/// returns given it, the component itself where Next's `dynamic` takes `.then((m) => m.Card)`.
fn stands_for<'b, 'a>(
    expression: &'b Expression<'a>,
    names: &mut LoadNames<'b, 'a>,
) -> Option<Loads<'b, 'a>> {
    match unwrap(expression) {
        Expression::ImportExpression(import) => Some(Loads::Module(import)),
        Expression::AwaitExpression(awaited) => stands_for(&awaited.argument, names),
        Expression::Identifier(identifier) => names
            .iter()
            .rev()
            .find(|(name, _)| *name == identifier.name.as_str())
            .map(|&(_, loads)| loads),
        Expression::StaticMemberExpression(member) => match stands_for(&member.object, names)? {
            Loads::Module(import) => Some(Loads::Export(import, member.property.name.as_str())),
            Loads::Export(..) => None,
        },
        Expression::ObjectExpression(object) => {
            let value = object.properties.iter().find_map(|property| match property {
                ObjectPropertyKind::ObjectProperty(property)
                    if matches!(&property.key, PropertyKey::StaticIdentifier(key) if key.name == "default") =>
                {
                    Some(&property.value)
                }
                _ => None,
            })?;
            match stands_for(value, names)? {
                loads @ Loads::Export(..) => Some(loads),
                Loads::Module(_) => None,
            }
        }
        Expression::CallExpression(call) => {
            let Expression::StaticMemberExpression(member) = unwrap(&call.callee) else {
                return None;
            };
            if member.property.name != "then" {
                return None;
            }
            let module @ Loads::Module(_) = stands_for(&member.object, names)? else {
                return None;
            };
            let depth = names.len();
            let loads = returned(
                call.arguments.first()?.as_expression()?,
                Some(module),
                names,
            );
            names.truncate(depth);
            loads
        }
        _ => None,
    }
}

/// Binds the names a pattern declares to what it is given: `module` to the module, and `{ Card }`
/// or `{ Card: Shown }` to its export `Card`.
fn bind_pattern<'b, 'a>(
    pattern: &'b BindingPattern<'a>,
    loads: Loads<'b, 'a>,
    names: &mut LoadNames<'b, 'a>,
) -> Option<()> {
    match pattern {
        BindingPattern::BindingIdentifier(identifier) => {
            names.push((identifier.name.as_str(), loads));
        }
        BindingPattern::ObjectPattern(object) => {
            let Loads::Module(import) = loads else {
                return None;
            };
            for property in &object.properties {
                if let (
                    PropertyKey::StaticIdentifier(key),
                    BindingPattern::BindingIdentifier(name),
                ) = (&property.key, &property.value)
                {
                    names.push((name.name.as_str(), Loads::Export(import, key.name.as_str())));
                }
            }
        }
        _ => return None,
    }
    Some(())
}

fn export_name(name: &ModuleExportName<'_>) -> String {
    name.name().to_string()
}

/// The facts the graph reads off one script.
fn collect(filename: &str, source: &str) -> ModuleFacts {
    let allocator = Allocator::default();
    let parsed = crate::evaluator::parse_source(&allocator, source, filename);
    let facts = ModuleFacts {
        hash: content_hash(source),
        ..ModuleFacts::default()
    };
    if parsed.panicked {
        return facts;
    }
    let semantic = SemanticBuilder::new_compiler()
        .with_build_nodes(true)
        .build(&parsed.program)
        .semantic;
    let nodes = semantic.nodes();
    let mut collector = Collector {
        nodes,
        scoping: semantic.scoping(),
        facts,
        index_of: HashMap::new(),
        specifier_index: HashMap::new(),
        bindings: HashMap::new(),
        loaded: HashSet::new(),
        pending: HashMap::new(),
    };

    // Every function that runs on its own, rather than as part of the code around it.
    for node in nodes.iter() {
        let start = match node.kind() {
            AstKind::Function(function) if function.body.is_some() => function.span.start,
            AstKind::ArrowFunctionExpression(arrow) => arrow.span.start,
            _ => continue,
        };
        if in_place(nodes, node.id()).is_some() {
            continue;
        }
        let index = u32::try_from(collector.facts.functions.len()).unwrap_or(u32::MAX);
        collector.index_of.insert(node.id(), index);
        collector.facts.functions.push(start);
    }

    // How many elements' classes each function writes.
    collector.facts.sites = vec![0; 1 + collector.facts.functions.len()];
    for node in nodes.iter() {
        let AstKind::JSXAttribute(attribute) = node.kind() else {
            continue;
        };
        if !matches!(&attribute.name, JSXAttributeName::Identifier(name) if name.name == "className" || name.name == "class")
            || !matches!(
                attribute.value,
                Some(JSXAttributeValue::ExpressionContainer(_))
            )
        {
            continue;
        }
        let slot = match context_of(nodes, node.id()).function {
            None => Some(0),
            Some(function) => collector
                .index_of
                .get(&function)
                .map(|&index| 1 + index as usize),
        };
        if let Some(slot) = slot {
            collector.facts.sites[slot] += 1;
        }
    }

    // What each name stands for.
    for statement in &parsed.program.body {
        let Statement::ImportDeclaration(import) = statement else {
            continue;
        };
        if import.import_kind.is_type() {
            continue;
        }
        let specifier = collector.specifier(import.source.value.as_str());
        for item in import.specifiers.iter().flatten() {
            match item {
                ImportDeclarationSpecifier::ImportSpecifier(item)
                    if !item.import_kind.is_type() =>
                {
                    collector.bind(
                        item.local.symbol_id.get(),
                        Target::Import(specifier, export_name(&item.imported)),
                    );
                }
                ImportDeclarationSpecifier::ImportDefaultSpecifier(item) => {
                    collector.bind(
                        item.local.symbol_id.get(),
                        Target::Import(specifier, "default".to_string()),
                    );
                }
                ImportDeclarationSpecifier::ImportNamespaceSpecifier(item) => {
                    collector.bind(item.local.symbol_id.get(), Target::Module(specifier));
                }
                ImportDeclarationSpecifier::ImportSpecifier(_) => {}
            }
        }
    }
    let mut aliases: Vec<(SymbolId, SymbolId)> = Vec::new();
    for node in nodes.iter() {
        match node.kind() {
            AstKind::Function(function) => {
                if let (Some(id), Some(&index)) = (&function.id, collector.index_of.get(&node.id()))
                {
                    collector.bind(id.symbol_id.get(), Target::Function(index));
                }
            }
            AstKind::VariableDeclarator(declarator) => {
                let BindingPattern::BindingIdentifier(id) = &declarator.id else {
                    continue;
                };
                let Some(init) = &declarator.init else {
                    continue;
                };
                match collector.value_of(init) {
                    Value::Function(function) => {
                        if let Some(&index) = collector.index_of.get(&function) {
                            collector.bind(id.symbol_id.get(), Target::Function(index));
                        }
                    }
                    Value::Alias(of) => {
                        if let Some(symbol) = id.symbol_id.get() {
                            aliases.push((symbol, of));
                        }
                    }
                    Value::Loaded(specifier, name) => {
                        collector.bind(id.symbol_id.get(), Target::Lazy(specifier, name));
                    }
                    Value::Other => {}
                }
            }
            _ => {}
        }
    }
    // `const Button = Base`, in rounds, so a chain of them reaches what its last one names.
    for _ in 0..8 {
        let mut changed = false;
        for &(symbol, of) in &aliases {
            if collector.bindings.contains_key(&symbol) {
                continue;
            }
            if let Some(target) = collector.bindings.get(&of).cloned() {
                collector.bindings.insert(symbol, target);
                changed = true;
            }
        }
        if !changed {
            break;
        }
    }

    // What runs what.
    let bindings: Vec<(SymbolId, Target)> = collector
        .bindings
        .iter()
        .map(|(symbol, target)| (*symbol, target.clone()))
        .collect();
    for (symbol, target) in &bindings {
        collector.reads(*symbol, target);
    }
    // A function bound to nothing is handed to whatever the code around it hands it to.
    let handed: Vec<(NodeId, u32)> = collector
        .index_of
        .iter()
        .filter(|&(&node, _)| !collector.bound(node))
        .map(|(&node, &index)| (node, index))
        .collect();
    for (node, index) in handed {
        collector.site(node, Weight::Unknown, Target::Function(index));
    }
    // A module loaded outside a loader hands every export to whatever reads what it loads.
    for node in nodes.iter() {
        let source = match node.kind() {
            AstKind::ImportExpression(import) if !collector.loaded.contains(&node.id()) => {
                match unwrap(&import.source) {
                    Expression::StringLiteral(source) => source.value.as_str(),
                    _ => continue,
                }
            }
            AstKind::CallExpression(call)
                if matches!(unwrap(&call.callee), Expression::Identifier(callee) if callee.name == "require")
                    && collector.symbol_of(&call.callee).is_none() =>
            {
                match call
                    .arguments
                    .first()
                    .and_then(|a| a.as_expression())
                    .map(unwrap)
                {
                    Some(Expression::StringLiteral(source)) => source.value.as_str(),
                    _ => continue,
                }
            }
            _ => continue,
        };
        let specifier = collector.specifier(source);
        collector.site(node.id(), Weight::Unknown, Target::Module(specifier));
    }
    for ((from, target), paths) in std::mem::take(&mut collector.pending) {
        let tails: Vec<&[Branch]> = paths.iter().map(Vec::as_slice).collect();
        let weight = if paths.len() == 1 || alternatives(&tails) <= 1 {
            Weight::Once
        } else {
            Weight::Many
        };
        collector.facts.edges.push((from, target, weight));
    }

    // What the module exports that may be a function.
    let binding = |collector: &Collector<'_, '_>, symbol: Option<SymbolId>| {
        symbol.and_then(|symbol| collector.bindings.get(&symbol).cloned())
    };
    let mut exports: Vec<(String, Target)> = Vec::new();
    for statement in &parsed.program.body {
        match statement {
            Statement::ExportDeclaration(export) => {
                if crate::evaluator::erased(&export.declaration) {
                    continue;
                }
                match &export.declaration {
                    Declaration::FunctionDeclaration(function) => {
                        if let Some(id) = &function.id
                            && let Some(target) = binding(&collector, id.symbol_id.get())
                        {
                            exports.push((id.name.to_string(), target));
                        }
                    }
                    Declaration::VariableDeclaration(declaration) => {
                        for declarator in &declaration.declarations {
                            if let BindingPattern::BindingIdentifier(id) = &declarator.id
                                && let Some(target) = binding(&collector, id.symbol_id.get())
                            {
                                exports.push((id.name.to_string(), target));
                            }
                        }
                    }
                    _ => {}
                }
            }
            Statement::ExportNamedDeclaration(export) if !export.export_kind.is_type() => {
                for specifier in &export.specifiers {
                    if specifier.export_kind.is_type() {
                        continue;
                    }
                    let ModuleExportName::IdentifierReference(local) = &specifier.local else {
                        continue;
                    };
                    let symbol = local.reference_id.get().and_then(|reference| {
                        collector.scoping.get_reference(reference).symbol_id()
                    });
                    if let Some(target) = binding(&collector, symbol) {
                        exports.push((export_name(&specifier.exported), target));
                    }
                }
            }
            Statement::ExportFromDeclaration(export) if !export.export_kind.is_type() => {
                let source = collector.specifier(export.source.value.as_str());
                for specifier in &export.specifiers {
                    if !specifier.export_kind.is_type() {
                        exports.push((
                            export_name(&specifier.exported),
                            Target::Import(source, export_name(&specifier.local)),
                        ));
                    }
                }
            }
            Statement::ExportAllDeclaration(export) if !export.export_kind.is_type() => {
                let source = collector.specifier(export.source.value.as_str());
                match &export.exported {
                    Some(name) => exports.push((export_name(name), Target::Module(source))),
                    None => collector.facts.stars.push(source),
                }
            }
            Statement::ExportDefaultDeclaration(export) => {
                let target = match &export.declaration {
                    ExportDefaultDeclarationKind::FunctionDeclaration(function) => collector
                        .index_of
                        .get(&function.node_id.get())
                        .map(|&index| Target::Function(index)),
                    ExportDefaultDeclarationKind::ClassDeclaration(_)
                    | ExportDefaultDeclarationKind::TSInterfaceDeclaration(_) => None,
                    declaration => match declaration.as_expression() {
                        Some(expression) => match collector.value_of(expression) {
                            Value::Function(function) => collector
                                .index_of
                                .get(&function)
                                .map(|&index| Target::Function(index)),
                            Value::Alias(symbol) => binding(&collector, Some(symbol)),
                            Value::Loaded(specifier, name) => Some(Target::Import(specifier, name)),
                            Value::Other => None,
                        },
                        None => None,
                    },
                };
                if let Some(target) = target {
                    exports.push(("default".to_string(), target));
                }
            }
            _ => {}
        }
    }
    collector.facts.exports = exports;
    collector.facts
}

/// The specifiers a file the graph cannot read names: a Vue, Svelte or Astro component's, an MDX
/// page's. Read off its text, a comment's or a string's too, so a module it may import is one it
/// is taken to import.
fn scanned_specifiers(source: &str) -> Vec<String> {
    let bytes = source.as_bytes();
    let mut specifiers = Vec::new();
    let mut index = 0;
    while index < bytes.len() {
        let keyword = if bytes[index..].starts_with(b"from") {
            4
        } else if bytes[index..].starts_with(b"import") {
            6
        } else {
            index += 1;
            continue;
        };
        let before = index.checked_sub(1).map(|at| bytes[at]);
        index += keyword;
        if before.is_some_and(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'$') {
            continue;
        }
        let mut at = index;
        while at < bytes.len() && (bytes[at].is_ascii_whitespace() || bytes[at] == b'(') {
            at += 1;
        }
        let Some(&quote) = bytes.get(at) else {
            break;
        };
        if !matches!(quote, b'"' | b'\'' | b'`') {
            continue;
        }
        let start = at + 1;
        let Some(length) = bytes[start..]
            .iter()
            .position(|&byte| byte == quote || byte == b'\n')
        else {
            break;
        };
        if bytes[start + length] == quote
            && let Ok(specifier) = std::str::from_utf8(&bytes[start..start + length])
        {
            specifiers.push(specifier.to_string());
        }
        index = start + length;
    }
    specifiers
}

fn is_script(path: &str) -> bool {
    Path::new(path)
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            matches!(
                extension,
                "js" | "jsx" | "ts" | "tsx" | "mjs" | "mts" | "cjs" | "cts"
            )
        })
}

/// A test, a story, a fixture or a mock, which renders components where no page does: a story of
/// every variant of a button renders it many times, and a test hands its body to the test runner.
fn is_beside_the_app(path: &str) -> bool {
    let path = Path::new(path);
    let named = path
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| {
            [
                ".test.",
                ".spec.",
                ".stories.",
                ".story.",
                ".fixture.",
                ".mock.",
                ".cy.",
                ".e2e.",
                ".bench.",
            ]
            .iter()
            .any(|kind| name.contains(kind))
                || name.ends_with(".d.ts")
        });
    named
        || path.components().any(|component| {
            matches!(
                component.as_os_str().to_str(),
                Some("__tests__" | "__mocks__" | "__fixtures__" | "__stories__")
            )
        })
}

/// What `collect` read of each file, while the file still hashes the same.
static FACTS: SharedCache<String, Arc<ModuleFacts>> = SharedCache::new();

pub(crate) fn poison_caches() {
    FACTS.poison();
}

pub(crate) fn cache_hits() -> u64 {
    FACTS.hits()
}

/// Read each file and collect its facts, on as many threads as there are cores.
#[expect(
    clippy::disallowed_methods,
    reason = "the graph keys each module by a hash of what it read here, which the fold compares with the module it folds: nothing read here is an evaluation's dependency"
)]
fn read_all(files: &[String]) -> Vec<Option<Arc<ModuleFacts>>> {
    let slots: Vec<Mutex<Option<Arc<ModuleFacts>>>> =
        files.iter().map(|_| Mutex::new(None)).collect();
    let next = AtomicUsize::new(0);
    let threads = std::thread::available_parallelism()
        .map_or(1, std::num::NonZeroUsize::get)
        .clamp(1, 8)
        .min(files.len().max(1));
    std::thread::scope(|scope| {
        for _ in 0..threads {
            scope.spawn(|| {
                loop {
                    let index = next.fetch_add(1, Ordering::Relaxed);
                    let Some(file) = files.get(index) else {
                        break;
                    };
                    let Ok(source) = std::fs::read_to_string(file) else {
                        continue;
                    };
                    let facts = if is_script(file) {
                        let hash = content_hash(&source);
                        match FACTS.get(file) {
                            Some(facts) if facts.hash == hash => facts,
                            _ => {
                                let facts = Arc::new(collect(file, &source));
                                FACTS.insert(file.clone(), Arc::clone(&facts));
                                facts
                            }
                        }
                    } else {
                        let mut facts = ModuleFacts::default();
                        for specifier in scanned_specifiers(&source) {
                            let index = u32::try_from(facts.specifiers.len()).unwrap_or(u32::MAX);
                            facts.specifiers.push(specifier);
                            facts
                                .edges
                                .push((None, Target::Module(index), Weight::Unknown));
                        }
                        Arc::new(facts)
                    };
                    if let Ok(mut slot) = slots[index].lock() {
                        *slot = Some(facts);
                    }
                }
            });
        }
    });
    slots
        .into_iter()
        .map(|slot| slot.into_inner().ok().flatten())
        .collect()
}

/// What the graph resolves a specifier with, as the evaluator does, against the files it holds.
pub(crate) struct GraphOptions {
    pub(crate) cwd: PathBuf,
    pub(crate) base_url: Option<PathBuf>,
    pub(crate) paths: Vec<(String, Vec<String>)>,
    /// The packages the files are of, by name: a bare specifier naming another is not looked up.
    pub(crate) packages: HashSet<String>,
    /// A library's build, whose every export is its consumers' to render, as many times as they do.
    pub(crate) library: bool,
}

/// The folder of a package's `package.json`, and what it declares.
type Scope = (PathBuf, Arc<serde_json::Value>);

struct Resolver<'g> {
    options: &'g GraphOptions,
    files: &'g HashMap<String, usize>,
    /// The nearest `package.json` above each folder: where it is, and its `imports`.
    scopes: RefCell<HashMap<PathBuf, Option<Scope>>>,
    project: crate::evaluator::ProjectEvaluator<'static>,
}

impl Resolver<'_> {
    fn module(&self, base: &Path) -> Option<usize> {
        path_candidates(base).into_iter().find_map(|candidate| {
            self.files
                .get(&normalize_path(candidate.to_string_lossy().as_ref()))
                .copied()
        })
    }

    #[expect(
        clippy::disallowed_methods,
        reason = "a manifest is read once per folder for the graph, which no evaluation's cache entry depends on"
    )]
    fn scope(&self, directory: &Path) -> Option<(PathBuf, Arc<serde_json::Value>)> {
        if let Some(found) = self.scopes.borrow().get(directory) {
            return found.clone();
        }
        let manifest = directory.join("package.json");
        let found = if manifest.is_file() {
            std::fs::read_to_string(&manifest)
                .ok()
                .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
                .map(|json| {
                    (
                        directory.to_path_buf(),
                        Arc::new(json.get("imports").cloned().unwrap_or_default()),
                    )
                })
        } else {
            directory.parent().and_then(|parent| self.scope(parent))
        };
        self.scopes
            .borrow_mut()
            .insert(directory.to_path_buf(), found.clone());
        found
    }

    fn resolve(&self, importer: &str, specifier: &str) -> Option<usize> {
        let importer = Path::new(importer);
        if specifier.starts_with('.') {
            return self.module(&importer.parent()?.join(specifier));
        }
        if Path::new(specifier).is_absolute() {
            return self.module(Path::new(specifier));
        }
        let mapping = self
            .options
            .paths
            .iter()
            .filter_map(|(pattern, targets)| {
                wildcard_match(pattern, specifier).map(|capture| (pattern, targets, capture))
            })
            .max_by_key(|(pattern, _, _)| path_mapping_priority(pattern));
        if let Some((_, targets, capture)) = mapping {
            let base = self.options.base_url.as_ref().unwrap_or(&self.options.cwd);
            return targets
                .iter()
                .find_map(|target| self.module(&base.join(target.replace('*', capture))));
        }
        if specifier.starts_with('#') {
            let (scope, imports) = self.scope(importer.parent()?)?;
            let (mapping, capture) = package_mapping(imports.as_object()?, specifier)?;
            let mut targets = Vec::new();
            collect_package_targets(mapping, &mut targets);
            return targets
                .iter()
                .find_map(|target| self.module(&scope.join(target.replace('*', capture))));
        }
        if let Some(base_url) = &self.options.base_url
            && let Some(found) = self.module(&base_url.join(specifier))
        {
            return Some(found);
        }
        let segments = if specifier.starts_with('@') { 2 } else { 1 };
        let package = specifier
            .splitn(segments + 1, '/')
            .take(segments)
            .collect::<Vec<_>>()
            .join("/");
        if !self.options.packages.contains(&package) {
            return None;
        }
        let found = self
            .project
            .resolve_specifier(&importer.to_string_lossy(), specifier)?;
        self.files.get(&found).copied().or_else(|| {
            let real = self.project.real_path(&found)?;
            self.files.get(&normalize_path(&real)).copied()
        })
    }
}

/// How many times a page runs each function of one module, read off the text whose hash it holds.
pub(crate) struct ModuleRuns {
    hash: u64,
    functions: HashMap<u32, Count>,
}

impl ModuleRuns {
    /// How many times a page runs the function starting at `start`; unknown for one the graph did
    /// not count.
    pub(crate) fn function(&self, start: u32) -> Count {
        self.functions
            .get(&start)
            .copied()
            .unwrap_or(Count::UNKNOWN)
    }
}

/// How many times a page runs each function of the project. @see the module's documentation
#[derive(Default)]
pub(crate) struct RenderGraph {
    modules: HashMap<String, ModuleRuns>,
}

impl RenderGraph {
    /// The runs of the module `filename` names, where `source` is the text they were read off.
    pub(crate) fn module(&self, filename: &str, source: &str) -> Option<&ModuleRuns> {
        let runs = self.modules.get(&normalize_path(filename))?;
        (runs.hash == content_hash(source)).then_some(runs)
    }

    pub(crate) fn build(files: &[String], options: &GraphOptions) -> Self {
        let files: Vec<String> = files
            .iter()
            .map(|file| normalize_path(file))
            .filter(|file| !is_beside_the_app(file))
            .collect::<HashSet<_>>()
            .into_iter()
            .collect();
        let read = read_all(&files);
        let mut paths: Vec<&String> = Vec::new();
        let mut facts: Vec<Arc<ModuleFacts>> = Vec::new();
        for (file, collected) in files.iter().zip(read) {
            if let Some(collected) = collected {
                paths.push(file);
                facts.push(collected);
            }
        }
        let by_path: HashMap<String, usize> = paths
            .iter()
            .enumerate()
            .map(|(index, path)| ((*path).clone(), index))
            .collect();

        // Each module's top level, then its functions.
        let mut base = Vec::with_capacity(facts.len());
        let mut total = 0usize;
        for module in &facts {
            base.push(total);
            total += 1 + module.functions.len();
        }

        let resolver = Resolver {
            options,
            files: &by_path,
            scopes: RefCell::new(HashMap::new()),
            project: crate::evaluator::ProjectEvaluator::new(
                std::iter::empty(),
                &[],
                Some(&crate::NativeProjectOptions {
                    cwd: Some(options.cwd.to_string_lossy().into_owned()),
                    base_url: options
                        .base_url
                        .as_ref()
                        .map(|base| base.to_string_lossy().into_owned()),
                    paths: Vec::new(),
                    tokens: None,
                    jsx: false,
                    class_prefix: None,
                }),
                Arc::new(crate::evaluator::TokenTable::new(Vec::new())),
            ),
        };
        let resolved: Vec<Vec<Option<usize>>> = facts
            .iter()
            .zip(&paths)
            .map(|(module, path)| {
                module
                    .specifiers
                    .iter()
                    .map(|specifier| resolver.resolve(path, specifier))
                    .collect()
            })
            .collect();

        let linker = Linker {
            facts: &facts,
            resolved: &resolved,
            base: &base,
            exports: RefCell::new(HashMap::new()),
            every: RefCell::new(HashMap::new()),
        };
        let mut in_edges: Vec<Vec<(u32, Weight)>> = vec![Vec::new(); total];
        let mut out_edges: Vec<Vec<(u32, Weight)>> = vec![Vec::new(); total];
        // The edges a page's own code follows: all but those into a module a loader loads.
        let mut page_edges: Vec<Vec<u32>> = vec![Vec::new(); total];
        let mut loaded: HashSet<usize> = HashSet::new();
        let mut edge = |from: usize, to: usize, weight: Weight, lazy: bool| {
            let (Ok(from32), Ok(to32)) = (u32::try_from(from), u32::try_from(to)) else {
                return;
            };
            in_edges[to].push((from32, weight));
            out_edges[from].push((to32, weight));
            if lazy {
                loaded.insert(to);
            } else {
                page_edges[from].push(to32);
            }
        };
        for (module, collected) in facts.iter().enumerate() {
            for (from, target, weight) in &collected.edges {
                let from = from.map_or(base[module], |index| base[module] + 1 + index as usize);
                let lazy = matches!(target, Target::Lazy(..));
                for to in linker.targets(module, target, *weight) {
                    edge(from, to, *weight, lazy);
                }
            }
            // A library's every export is rendered by whoever installs it, as often as they do.
            if options.library {
                for to in linker.exported(module) {
                    edge(base[module], to, Weight::Unknown, false);
                }
            }
        }

        let roots = roots(&base, total, &in_edges);
        let counts = walk(&roots, total, &in_edges, &out_edges);
        // A module the graph scanned rather than parsed counts no classes.
        let mut sites = vec![0u32; total];
        for (module, collected) in facts.iter().enumerate() {
            for (slot, &count) in collected.sites.iter().enumerate() {
                sites[base[module] + slot] = count;
            }
        }
        let pages: Vec<usize> = roots
            .iter()
            .copied()
            .chain(loaded.into_iter().filter(|node| !roots.contains(node)))
            .collect();
        let wide = wide(&pages, &sites, &page_edges);
        let mut modules = HashMap::with_capacity(facts.len());
        for (module, collected) in facts.iter().enumerate() {
            let functions = collected
                .functions
                .iter()
                .enumerate()
                .map(|(index, &start)| {
                    let node = base[module] + 1 + index;
                    // Rendered on most pages a visitor views, the elements of a page cost the
                    // pages more than the sheet: as when it renders on many elements of one.
                    let count = if wide[node] {
                        counts[node].times(Weight::Many)
                    } else {
                        counts[node]
                    };
                    (start, count)
                })
                .collect();
            modules.insert(
                paths[module].clone(),
                ModuleRuns {
                    hash: collected.hash,
                    functions,
                },
            );
        }
        Self { modules }
    }
}

/// What each module's names stand for across the project.
struct Linker<'l> {
    facts: &'l [Arc<ModuleFacts>],
    resolved: &'l [Vec<Option<usize>>],
    base: &'l [usize],
    exports: RefCell<HashMap<(usize, String), Option<usize>>>,
    every: RefCell<HashMap<usize, Vec<usize>>>,
}

impl Linker<'_> {
    fn module_of(&self, module: usize, specifier: u32) -> Option<usize> {
        *self.resolved[module].get(specifier as usize)?
    }

    /// The function a module's export is, followed through re-exports.
    fn export(&self, module: usize, name: &str, depth: u32) -> Option<usize> {
        if depth > 32 {
            return None;
        }
        let key = (module, name.to_string());
        if let Some(found) = self.exports.borrow().get(&key) {
            return *found;
        }
        // A cycle of re-exports names nothing.
        self.exports.borrow_mut().insert(key.clone(), None);
        let facts = &self.facts[module];
        let found = match facts.exports.iter().find(|(exported, _)| exported == name) {
            Some((_, Target::Function(index))) => Some(self.base[module] + 1 + *index as usize),
            Some((_, Target::Import(specifier, imported) | Target::Lazy(specifier, imported))) => {
                self.module_of(module, *specifier)
                    .and_then(|target| self.export(target, imported, depth + 1))
            }
            Some((_, Target::Module(_))) => None,
            None if name != "default" => facts.stars.iter().find_map(|&star| {
                self.module_of(module, star)
                    .and_then(|target| self.export(target, name, depth + 1))
            }),
            None => None,
        };
        self.exports.borrow_mut().insert(key, found);
        found
    }

    /// Every function a module exports, its own and those it re-exports.
    fn exported(&self, module: usize) -> Vec<usize> {
        if let Some(found) = self.every.borrow().get(&module) {
            return found.clone();
        }
        self.every.borrow_mut().insert(module, Vec::new());
        let facts = &self.facts[module];
        let mut found: Vec<usize> = facts
            .exports
            .iter()
            .filter_map(|(name, _)| self.export(module, name, 0))
            .collect();
        for &star in &facts.stars {
            if let Some(target) = self.module_of(module, star) {
                found.extend(self.exported(target));
            }
        }
        found.sort_unstable();
        found.dedup();
        self.every.borrow_mut().insert(module, found.clone());
        found
    }

    /// The functions a site in `module` naming `target` runs.
    fn targets(&self, module: usize, target: &Target, weight: Weight) -> Vec<usize> {
        match target {
            Target::Function(index) => vec![self.base[module] + 1 + *index as usize],
            Target::Import(specifier, name) | Target::Lazy(specifier, name) => self
                .module_of(module, *specifier)
                .and_then(|target| self.export(target, name, 0))
                .into_iter()
                .collect(),
            // Whatever reads a namespace or a module loaded so may run any export of it.
            Target::Module(specifier) if weight == Weight::Unknown => self
                .module_of(module, *specifier)
                .map(|target| self.exported(target))
                .unwrap_or_default(),
            Target::Module(_) => Vec::new(),
        }
    }
}

/// What the graph walks from: each module's top level, and each function nothing in the project
/// runs. A recursive component nothing else renders is one too, which renders itself many times.
fn roots(base: &[usize], total: usize, in_edges: &[Vec<(u32, Weight)>]) -> Vec<usize> {
    let mut roots: Vec<usize> = base.to_vec();
    let tops: HashSet<usize> = base.iter().copied().collect();
    roots.extend((0..total).filter(|&node| {
        !tops.contains(&node)
            && in_edges[node]
                .iter()
                .all(|&(from, _)| from as usize == node)
    }));
    roots
}

/// The share of a project's element classes past which a page is taken to be one most visitors
/// render on most views: a layout, or one of a site's few pages. Its elements' classes are written
/// into the page on each view, which then costs more than the sheet, loaded once, saves, so they
/// keep their compounds. A page of an app with many pages writes a small share of them. Measured on
/// a documentation site whose four largest pages write 19% to 29% of its classes each, and an app
/// with 884 pages, of which 56 write more than 3%: past 3%, that app's sheet loses 11.7% under
/// brotli and its pages gain 0.68%; with no bound, the site's pages gained 6% to save 1% of its
/// sheet.
const WIDE_PAGE_SHARE: f64 = 0.03;

/// Which functions a page renders that writes more than `WIDE_PAGE_SHARE` of the project's element
/// classes. A page is a root, or what a loader loads, and holds what it reaches through anything
/// but a loader.
fn wide(pages: &[usize], sites: &[u32], page_edges: &[Vec<u32>]) -> Vec<bool> {
    let total = sites.len();
    let all: u64 = sites.iter().map(|&count| u64::from(count)).sum();
    let mut wide = vec![false; total];
    if all == 0 {
        return wide;
    }
    #[expect(
        clippy::cast_precision_loss,
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "a share of a count that fits in a u64, compared with a bound"
    )]
    let bound = (all as f64 * WIDE_PAGE_SHARE) as u64;
    let mut stamp: Vec<u32> = vec![0; total];
    let mut reached: Vec<usize> = Vec::new();
    for (round, &page) in pages.iter().enumerate() {
        let round = u32::try_from(round + 1).unwrap_or(u32::MAX);
        reached.clear();
        stamp[page] = round;
        reached.push(page);
        let mut mass = 0u64;
        let mut next = 0;
        while let Some(&node) = reached.get(next) {
            next += 1;
            mass += u64::from(sites[node]);
            for &to in &page_edges[node] {
                let to = to as usize;
                if stamp[to] != round {
                    stamp[to] = round;
                    reached.push(to);
                }
            }
        }
        if mass > bound {
            for &node in &reached {
                wide[node] = true;
            }
        }
    }
    wide
}

/// Walk each root on its own. What each function runs is counted for every root that reaches it,
/// the most of any one root kept, and whether any root reaches it where the build cannot count.
fn walk(
    roots: &[usize],
    total: usize,
    in_edges: &[Vec<(u32, Weight)>],
    out_edges: &[Vec<(u32, Weight)>],
) -> Vec<Count> {
    let mut best: Vec<Option<Count>> = vec![None; total];
    let mut value: Vec<Count> = vec![Count::NONE; total];
    // The root each node's value was last counted for, plus one.
    let mut stamp: Vec<u32> = vec![0; total];
    let mut reached: Vec<usize> = Vec::new();
    let mut queue: Vec<usize> = Vec::new();
    for (round, &root) in roots.iter().enumerate() {
        let round = u32::try_from(round + 1).unwrap_or(u32::MAX);
        reached.clear();
        stamp[root] = round;
        value[root] = Count::ONCE;
        reached.push(root);
        queue.clear();
        queue.push(root);
        while let Some(node) = queue.pop() {
            for &(to, _) in &out_edges[node] {
                let to = to as usize;
                let mut count = if to == root { Count::ONCE } else { Count::NONE };
                for &(from, weight) in &in_edges[to] {
                    let from = from as usize;
                    if stamp[from] == round {
                        count = count.plus(value[from].times(weight));
                    }
                }
                if stamp[to] != round {
                    stamp[to] = round;
                    reached.push(to);
                    value[to] = count;
                    queue.push(to);
                } else if value[to] != count {
                    value[to] = count;
                    queue.push(to);
                }
            }
        }
        for &node in &reached {
            let count = value[node];
            best[node] = Some(match best[node] {
                None => count,
                Some(seen) => Count {
                    n: seen.n.max(count.n),
                    unknown: seen.unknown || count.unknown,
                },
            });
        }
    }
    best.into_iter()
        .map(|count| count.unwrap_or(Count::UNKNOWN))
        .collect()
}

/// How many elements of a page the class string made at `node` reaches, counted to two.
///
/// The string is followed to where it is read: through a condition or a join of text or of `cx`,
/// to an attribute of an element, into a `const` and to each of its reads, or to the reads of a
/// style object's property. Each is counted as many times as a page runs the code it is in, sites
/// no run reaches together once. Anywhere else, unknown: a prop that is no component's `className`
/// may be written on each of a list's items, and what a function returns read twice.
pub(crate) fn class_count(
    semantic: &oxc_semantic::Semantic<'_>,
    runs: &ModuleRuns,
    node: NodeId,
    is_join: &dyn Fn(&CallExpression<'_>) -> bool,
    property_reads: &dyn Fn(NodeId) -> Option<Vec<NodeId>>,
) -> Count {
    let mut sites = Vec::new();
    if !readers(semantic, node, 0, &mut sites, is_join, property_reads) {
        return Count::UNKNOWN;
    }
    sites_count(semantic.nodes(), runs, &sites)
}

/// How many times a page runs the sites, all in one module.
pub(crate) fn sites_count(nodes: &AstNodes<'_>, runs: &ModuleRuns, sites: &[NodeId]) -> Count {
    let mut total = Count::NONE;
    let mut groups: HashMap<NodeId, Vec<Vec<Branch>>> = HashMap::new();
    for &site in sites {
        let context = context_of(nodes, site);
        let Some(function) = context.function else {
            // An element made at a module's top level is rendered wherever it is read.
            return Count::UNKNOWN;
        };
        if context.repeat {
            total = total.plus(
                runs.function(nodes.kind(function).span().start)
                    .times(Weight::Many),
            );
            continue;
        }
        groups
            .entry(function)
            .or_default()
            .push(branch_path(nodes, site, Some(function)));
    }
    for (function, paths) in groups {
        let runs = runs.function(nodes.kind(function).span().start);
        let tails: Vec<&[Branch]> = paths.iter().map(Vec::as_slice).collect();
        total = total.plus(if alternatives(&tails) <= 1 {
            runs
        } else {
            runs.times(Weight::Many)
        });
    }
    total
}

/// Where the value at `node` is read, into `sites`; `false` where somewhere the count cannot follow.
fn readers(
    semantic: &oxc_semantic::Semantic<'_>,
    node: NodeId,
    depth: u32,
    sites: &mut Vec<NodeId>,
    is_join: &dyn Fn(&CallExpression<'_>) -> bool,
    property_reads: &dyn Fn(NodeId) -> Option<Vec<NodeId>>,
) -> bool {
    let nodes = semantic.nodes();
    let scoping = semantic.scoping();
    let mut current = node;
    loop {
        let span = nodes.kind(current).span();
        let parent = nodes.parent_id(current);
        if parent == current {
            return false;
        }
        match nodes.kind(parent) {
            kind if is_wrapper(kind) => {}
            AstKind::LogicalExpression(_) | AstKind::TemplateLiteral(_) => {}
            AstKind::ConditionalExpression(conditional) if conditional.test.span() != span => {}
            AstKind::BinaryExpression(binary)
                if binary.operator == oxc_syntax::operator::BinaryOperator::Addition => {}
            AstKind::CallExpression(call) if call.callee.span() != span && is_join(call) => {}
            AstKind::JSXExpressionContainer(_) => {
                let AstKind::JSXAttribute(attribute) = nodes.parent_kind(parent) else {
                    return false;
                };
                // An element's class, or a component's, which it writes on one element: any other
                // prop may be written on many.
                let class = matches!(
                    &attribute.name,
                    JSXAttributeName::Identifier(name) if name.name == "className" || name.name == "class"
                );
                if class {
                    sites.push(parent);
                }
                return class;
            }
            AstKind::VariableDeclarator(declarator)
                if declarator
                    .init
                    .as_ref()
                    .is_some_and(|init| init.span() == span) =>
            {
                let BindingPattern::BindingIdentifier(id) = &declarator.id else {
                    return false;
                };
                let Some(symbol) = id.symbol_id.get() else {
                    return false;
                };
                // Exported, its reads are other modules' too.
                let declaration = nodes.parent_id(parent);
                if depth >= 6
                    || matches!(
                        nodes.parent_kind(declaration),
                        AstKind::ExportDeclaration(_)
                    )
                {
                    return false;
                }
                for reference in scoping.get_resolved_references(symbol) {
                    let flags = reference.flags();
                    if flags.is_write() {
                        return false;
                    }
                    if !flags.is_value() || flags.is_value_as_type() {
                        continue;
                    }
                    if matches!(
                        nodes.parent_kind(reference.node_id()),
                        AstKind::ExportSpecifier(_) | AstKind::ExportDefaultDeclaration(_)
                    ) || !readers(
                        semantic,
                        reference.node_id(),
                        depth + 1,
                        sites,
                        is_join,
                        property_reads,
                    ) {
                        return false;
                    }
                }
                return true;
            }
            AstKind::ObjectProperty(_) => {
                let Some(reads) = property_reads(current) else {
                    return false;
                };
                if depth >= 6 {
                    return false;
                }
                return reads.into_iter().all(|read| {
                    readers(semantic, read, depth + 1, sites, is_join, property_reads)
                });
            }
            _ => return false,
        }
        current = parent;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn graph(files: &[(&str, &str)]) -> (tempfile_dir::Dir, RenderGraph) {
        let dir = tempfile_dir::Dir::new();
        let paths: Vec<String> = files
            .iter()
            .map(|(name, source)| dir.write(name, source))
            .collect();
        let options = GraphOptions {
            cwd: dir.path.clone(),
            base_url: None,
            paths: Vec::new(),
            packages: HashSet::new(),
            library: false,
        };
        let graph = RenderGraph::build(&paths, &options);
        (dir, graph)
    }

    /// The count of the function starting where `needle` does in `name`.
    fn count(
        dir: &tempfile_dir::Dir,
        graph: &RenderGraph,
        name: &str,
        source: &str,
        needle: &str,
    ) -> Count {
        let path = dir.path.join(name);
        let runs = graph
            .module(&path.to_string_lossy(), source)
            .expect("the module is in the graph");
        let start = u32::try_from(source.find(needle).expect("the needle is in the source"))
            .expect("a small source");
        runs.function(start)
    }

    mod tempfile_dir {
        use std::path::PathBuf;

        pub(super) struct Dir {
            pub(super) path: PathBuf,
        }

        impl Dir {
            pub(super) fn new() -> Self {
                let path = std::env::temp_dir().join(format!(
                    "bamboo-render-{}-{}",
                    std::process::id(),
                    std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map_or(0, |elapsed| elapsed.as_nanos())
                ));
                std::fs::create_dir_all(&path).expect("a scratch folder");
                Self { path }
            }

            pub(super) fn write(&self, name: &str, source: &str) -> String {
                let path = self.path.join(name);
                if let Some(parent) = path.parent() {
                    std::fs::create_dir_all(parent).expect("a scratch folder");
                }
                std::fs::write(&path, source).expect("a scratch file");
                path.to_string_lossy().into_owned()
            }
        }

        impl Drop for Dir {
            fn drop(&mut self) {
                let _ = std::fs::remove_dir_all(&self.path);
            }
        }
    }

    const ONCE: Count = Count::ONCE;
    const MANY: Count = Count {
        n: 2,
        unknown: false,
    };

    #[test]
    fn a_page_renders_each_component_it_names_once() {
        let page = "import { Card } from './card'\nexport default function Page() { return <main><Card /></main> }\n";
        let card = "export function Card() { return <div /> }\n";
        let (dir, graph) = graph(&[("page.tsx", page), ("card.tsx", card)]);
        assert_eq!(count(&dir, &graph, "page.tsx", page, "function Page"), ONCE);
        assert_eq!(count(&dir, &graph, "card.tsx", card, "function Card"), ONCE);
    }

    /// Pages enough that each of them writes a small share of the project's element classes.
    fn small_pages() -> Vec<(String, String)> {
        (0..40)
            .map(|index| {
                (
                    format!("pages/p{index}.tsx"),
                    format!("export default function P{index}() {{ return <p className={{css({{}})}} /> }}\n"),
                )
            })
            .collect()
    }

    #[test]
    fn a_page_writing_a_large_share_of_the_classes_renders_on_many_views() {
        let layout = "import { Header } from './header'\nexport default function Layout({ children }) { return <body><Header />{children}</body> }\n";
        let header = "export function Header() { return <header className={css({})}><a className={css({})} /></header> }\n";
        let page = "import { Card } from './card'\nexport default function Page() { return <main><Card /></main> }\n";
        let card = "export function Card() { return <div className={css({})} /> }\n";
        let pages = small_pages();
        let mut files: Vec<(&str, &str)> = vec![
            ("layout.tsx", layout),
            ("header.tsx", header),
            ("page.tsx", page),
            ("card.tsx", card),
        ];
        files.extend(
            pages
                .iter()
                .map(|(name, source)| (name.as_str(), source.as_str())),
        );
        let (dir, graph) = graph(&files);
        // The layout writes 2 of 43 classes, past 3%; the page 1 of them.
        assert_eq!(
            count(&dir, &graph, "header.tsx", header, "function Header"),
            MANY
        );
        assert_eq!(count(&dir, &graph, "card.tsx", card, "function Card"), ONCE);
    }

    #[test]
    fn a_page_a_loader_loads_writes_its_own_share() {
        let app = "import { lazy } from 'react'\nconst Page = lazy(() => import('./page'))\nexport function App() { return <div className={css({})}><Page /></div> }\n";
        let page = "export default function Page() { return <main className={css({})} /> }\n";
        let pages = small_pages();
        let mut files: Vec<(&str, &str)> = vec![("app.tsx", app), ("page.tsx", page)];
        files.extend(
            pages
                .iter()
                .map(|(name, source)| (name.as_str(), source.as_str())),
        );
        let (dir, graph) = graph(&files);
        // Each writes 1 of 42 classes: the app's count does not hold the page's.
        assert_eq!(count(&dir, &graph, "app.tsx", app, "function App"), ONCE);
        assert_eq!(count(&dir, &graph, "page.tsx", page, "function Page"), ONCE);
    }

    #[test]
    fn a_list_renders_its_item_many_times() {
        let page = "import { Item } from './item'\nexport default function Page({ items }) { return <ul>{items.map((item) => <Item key={item} />)}</ul> }\n";
        let item = "export const Item = () => <li />\n";
        let (dir, graph) = graph(&[("page.tsx", page), ("item.tsx", item)]);
        assert_eq!(count(&dir, &graph, "item.tsx", item, "() =>"), MANY);
    }

    #[test]
    fn two_pages_rendering_a_component_once_each_render_it_once() {
        let home = "import { Header } from './header'\nexport default function Home() { return <Header /> }\n";
        let about = "import { Header } from './header'\nexport default function About() { return <Header /> }\n";
        let header = "export function Header() { return <header /> }\n";
        let (dir, graph) = graph(&[
            ("home.tsx", home),
            ("about.tsx", about),
            ("header.tsx", header),
        ]);
        assert_eq!(
            count(&dir, &graph, "header.tsx", header, "function Header"),
            ONCE
        );
    }

    #[test]
    fn sites_that_cannot_render_together_render_once() {
        let page = "import { Spinner } from './spinner'\nexport default function Page({ loading, error }) {\n  if (loading) return <Spinner />\n  return error ? <Spinner /> : <div><Spinner /></div>\n}\n";
        let both = "import { Spinner } from './spinner'\nexport default function Both() { return <div><Spinner /><Spinner /></div> }\n";
        let spinner = "export function Spinner() { return <span /> }\n";
        let (dir, graph1) = graph(&[("page.tsx", page), ("spinner.tsx", spinner)]);
        assert_eq!(
            count(&dir, &graph1, "spinner.tsx", spinner, "function Spinner"),
            ONCE
        );
        let (dir, graph2) = graph(&[("both.tsx", both), ("spinner.tsx", spinner)]);
        assert_eq!(
            count(&dir, &graph2, "spinner.tsx", spinner, "function Spinner"),
            MANY
        );
    }

    #[test]
    fn a_component_handed_over_runs_an_unknown_number_of_times() {
        let page = "import { Row } from './row'\nimport { Table } from './table'\nexport default function Page() { return <Table row={Row} /> }\n";
        let row = "export function Row() { return <tr /> }\n";
        let table = "export function Table({ row: Row }) { return <table><Row /></table> }\n";
        let (dir, graph) = graph(&[("page.tsx", page), ("row.tsx", row), ("table.tsx", table)]);
        assert!(!count(&dir, &graph, "row.tsx", row, "function Row").at_most_once());
    }

    #[test]
    fn a_render_prop_runs_an_unknown_number_of_times() {
        let page = "import { Row } from './row'\nexport default function Page({ List }) { return <List render={() => <Row />} /> }\n";
        let row = "export function Row() { return <tr /> }\n";
        let (dir, graph) = graph(&[("page.tsx", page), ("row.tsx", row)]);
        assert!(!count(&dir, &graph, "row.tsx", row, "function Row").at_most_once());
    }

    #[test]
    fn a_wrapped_and_lazily_loaded_component_is_followed() {
        let page = "import { lazy } from 'react'\nconst Card = lazy(() => import('./card'))\nexport default function Page({ items }) { return items.map(() => <Card />) }\n";
        let card = "import { memo } from 'react'\nfunction Card() { return <div /> }\nexport default memo(Card)\n";
        let (dir, graph) = graph(&[("page.tsx", page), ("card.tsx", card)]);
        assert_eq!(count(&dir, &graph, "card.tsx", card, "function Card"), MANY);
    }

    /// The count of `Card` and of the module's other export where a list renders what `loader`
    /// loads, and where a page renders it once.
    fn loaded(card: &str, loader: &str) -> (Count, Count, Count) {
        let list = format!(
            "const Card = {loader}\nexport default function Page({{ items }}) {{ return items.map(() => <Card />) }}\n"
        );
        let once = format!(
            "const Card = {loader}\nexport default function Page() {{ return <main><Card /></main> }}\n"
        );
        let (dir, graph1) = graph(&[("page.tsx", &list), ("card.tsx", card)]);
        let listed = count(&dir, &graph1, "card.tsx", card, "function Card");
        let other = count(&dir, &graph1, "card.tsx", card, "function Other");
        let (dir, graph2) = graph(&[("page.tsx", &once), ("card.tsx", card)]);
        (
            listed,
            other,
            count(&dir, &graph2, "card.tsx", card, "function Card"),
        )
    }

    #[test]
    fn each_way_of_writing_a_loader_renders_the_export_it_names() {
        let card = "export function Card() { return <div /> }\nexport default function Other() { return <p /> }\n";
        for loader in [
            "lazy(() => import('./card').then((m) => ({ default: m.Card })))",
            "lazy(() => import('./card').then(({ Card }) => ({ default: Card })))",
            "lazy(async () => ({ default: (await import('./card')).Card }))",
            "lazy(async () => { return { default: (await import('./card')).Card } })",
            "lazy(async () => { const module = await import('./card'); return { default: module.Card } })",
            "lazy(async function () { const { Card: Shown } = await import('./card'); ready = true; return { default: Shown } })",
            "dynamic(() => import('./card').then((m) => m.Card), { ssr: false })",
            "loadable(() => import('./card'), { resolveComponent: (m) => m.Card })",
        ] {
            assert_eq!(loaded(card, loader), (MANY, ONCE, ONCE), "{loader}");
        }
        let card = "export default function Card() { return <div /> }\nexport function Other() { return <p /> }\n";
        for loader in [
            "lazy(() => import('./card'))",
            "lazy(async () => await import('./card'))",
            "lazy(() => { return import('./card') })",
            "lazy(function () { return import('./card') })",
            "lazy(() => import('./card').then((m) => ({ default: m.default })))",
        ] {
            assert_eq!(loaded(card, loader), (MANY, ONCE, ONCE), "{loader}");
        }
    }

    #[test]
    fn a_loader_whose_function_chooses_what_it_loads_hands_every_export_over() {
        let card = "export function Card() { return <div /> }\nexport default function Other() { return <p /> }\n";
        for loader in [
            "lazy(async () => { if (flag) return import('./other'); return import('./card') })",
            "lazy(() => retry(() => import('./card')))",
            "lazy(() => import('./card').then((m) => ({ default: m[name] })))",
            "loadable(() => import('./card'), { resolveComponent: (m, props) => m[props.name] })",
        ] {
            let (listed, other, once) = loaded(card, loader);
            assert!(!listed.at_most_once(), "{loader}");
            assert!(!other.at_most_once(), "{loader}");
            assert!(!once.at_most_once(), "{loader}");
        }
    }

    #[test]
    fn re_exports_and_namespaces_are_followed() {
        let page = "import * as ui from './ui'\nexport default function Page({ items }) { return items.map(() => <ui.Badge />) }\n";
        let index = "export * from './badge'\n";
        let badge = "export function Badge() { return <b /> }\n";
        let (dir, graph) = graph(&[
            ("page.tsx", page),
            ("ui/index.ts", index),
            ("ui/badge.tsx", badge),
        ]);
        assert_eq!(
            count(&dir, &graph, "ui/badge.tsx", badge, "function Badge"),
            MANY
        );
    }

    #[test]
    fn a_recursive_component_runs_many_times() {
        let tree = "export default function Tree({ node }) { return <ul>{node.children.length ? <Tree node={node.children[0]} /> : null}</ul> }\n";
        let (dir, graph) = graph(&[("tree.tsx", tree)]);
        assert_eq!(count(&dir, &graph, "tree.tsx", tree, "function Tree"), MANY);
    }

    #[test]
    fn a_story_does_not_count() {
        let page =
            "import { Card } from './card'\nexport default function Page() { return <Card /> }\n";
        let story =
            "import { Card } from './card'\nexport const All = () => <><Card /><Card /></>\n";
        let card = "export function Card() { return <div /> }\n";
        let (dir, graph) = graph(&[
            ("page.tsx", page),
            ("card.stories.tsx", story),
            ("card.tsx", card),
        ]);
        assert_eq!(count(&dir, &graph, "card.tsx", card, "function Card"), ONCE);
    }

    #[test]
    fn a_component_a_file_the_graph_cannot_read_imports_is_unknown() {
        let card = "export function Card() { return <div /> }\n";
        let view = "<script setup>\nimport { Card } from './card'\n</script>\n<template><Card v-for=\"i in 3\" /></template>\n";
        let (dir, graph) = graph(&[("card.tsx", card), ("view.vue", view)]);
        assert!(!count(&dir, &graph, "card.tsx", card, "function Card").at_most_once());
    }

    #[test]
    fn a_file_the_graph_scans_counts_no_classes() {
        let view = "<template><p class=\"lead\" /></template>\n";
        let page = "import { Card } from './card'\nexport default function Page() { return <main><Card /></main> }\n";
        let card = "export function Card() { return <div className={css({})} /> }\n";
        let pages = small_pages();
        let mut files: Vec<(&str, &str)> =
            vec![("view.vue", view), ("page.tsx", page), ("card.tsx", card)];
        files.extend(
            pages
                .iter()
                .map(|(name, source)| (name.as_str(), source.as_str())),
        );
        let (dir, graph) = graph(&files);
        assert_eq!(count(&dir, &graph, "card.tsx", card, "function Card"), ONCE);
    }

    #[test]
    fn a_library_hands_every_export_to_its_consumers() {
        let card = "export function Card() { return <div /> }\n";
        let dir = tempfile_dir::Dir::new();
        let path = dir.write("card.tsx", card);
        let options = GraphOptions {
            cwd: dir.path.clone(),
            base_url: None,
            paths: Vec::new(),
            packages: HashSet::new(),
            library: true,
        };
        let graph = RenderGraph::build(&[path], &options);
        assert!(!count(&dir, &graph, "card.tsx", card, "function Card").at_most_once());
    }

    #[test]
    fn a_module_changed_since_is_not_answered_for() {
        let card = "export function Card() { return <div /> }\n";
        let (dir, graph) = graph(&[("card.tsx", card)]);
        let path = dir.path.join("card.tsx");
        assert!(graph.module(&path.to_string_lossy(), card).is_some());
        assert!(
            graph
                .module(&path.to_string_lossy(), "export {}\n")
                .is_none()
        );
    }

    #[test]
    fn the_specifiers_a_component_file_names_are_read_off_its_text() {
        assert_eq!(
            scanned_specifiers(
                "<script>\nimport A from './a'\nimport { b } from \"./b\"\nconst c = import('./c')\n</script>"
            ),
            vec!["./a", "./b", "./c"]
        );
    }
}
