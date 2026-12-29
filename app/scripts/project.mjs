// GitHub Project #46, the task list of the two repos (docs/WORKFLOW.md), from
// the command line, through `gh` (signed in, with the `project` scope):
//
//   node app/scripts/project.mjs list [--all]               the items in the project's order, Done ones left out unless --all
//   node app/scripts/project.mjs fields                     each single-select field and its options
//   node app/scripts/project.mjs add <issue or PR url>      adds it, prints its item id
//   node app/scripts/project.mjs add-draft <title> <file>   adds a draft item (work outside the repos), prints its item id
//   node app/scripts/project.mjs set <item> Field=Option…   e.g. Status=Backlog Priority=P1 (an option matches by its name, or its part after "::", or the start of either)
//   node app/scripts/project.mjs move <item> <after|top>    puts the item right after another, or first
//
// <item> is an item id (PVTI_…) or an issue's `repo#number`, such as `courtier-intelligent-back#12`.
// The order `list` prints is the project's manual order, which the "Next To Do" view shows.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const _ORG = 'karma-solutions-org';
const _NUMBER = 46;

function _gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function _graphql(query, variables = {}) {
  const args = ['api', 'graphql', '-f', `query=${query}`];
  for (const [name, value] of Object.entries(variables)) {
    // -F types a number; -f keeps a string as typed, where -F would read a value starting with @ as a file.
    args.push(typeof value === 'number' ? '-F' : '-f', `${name}=${value}`);
  }
  const result = JSON.parse(_gh(args));
  if (result.errors) {
    throw new Error(result.errors.map((error) => error.message).join('\n'));
  }
  return result.data;
}

function _project() {
  return _graphql(
    `query($org: String!, $number: Int!) {
      organization(login: $org) {
        projectV2(number: $number) {
          id
          fields(first: 50) { nodes { ... on ProjectV2SingleSelectField { id name options { id name } } } }
        }
      }
    }`,
    { org: _ORG, number: _NUMBER },
  ).organization.projectV2;
}

function _items() {
  const items = [];
  let after = null;
  do {
    const page = _graphql(
      `query($org: String!, $number: Int!, $after: String) {
        organization(login: $org) {
          projectV2(number: $number) {
            items(first: 100, after: $after) {
              pageInfo { hasNextPage endCursor }
              nodes {
                id
                content {
                  ... on Issue { number title state repository { name } }
                  ... on PullRequest { number title state repository { name } }
                  ... on DraftIssue { title }
                }
                fieldValues(first: 20) {
                  nodes { ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2FieldCommon { name } } } }
                }
              }
            }
          }
        }
      }`,
      after ? { org: _ORG, number: _NUMBER, after } : { org: _ORG, number: _NUMBER },
    ).organization.projectV2.items;
    for (const node of page.nodes) {
      const values = Object.fromEntries(
        node.fieldValues.nodes
          .filter((value) => value.field)
          .map((value) => [value.field.name, value.name]),
      );
      const content = node.content ?? {};
      items.push({
        id: node.id,
        ref: content.repository ? `${content.repository.name}#${content.number}` : 'draft',
        title: content.title ?? '',
        values,
      });
    }
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return items;
}

function _short(option) {
  return option ? option.replace(/^\w+::/, '').replace(/^(M\d) .*/, '$1') : '-';
}

function _itemId(ref) {
  if (ref.startsWith('PVTI_')) {
    return ref;
  }
  const item = _items().find((candidate) => candidate.ref === ref);
  if (!item) {
    throw new Error(`${ref} is not in Project #${_NUMBER}`);
  }
  return item.id;
}

function _option(field, wanted) {
  const lower = wanted.toLowerCase();
  const names = (option) => [option.name.toLowerCase(), _short(option.name).toLowerCase()];
  const exact = field.options.filter((option) => names(option).includes(lower));
  const matches = exact.length
    ? exact
    : field.options.filter((option) => names(option).some((name) => name.startsWith(lower)));
  if (matches.length !== 1) {
    const listed = field.options.map((option) => option.name).join(', ');
    throw new Error(
      `${field.name}=${wanted} matches ${matches.length} options; the options are: ${listed}`,
    );
  }
  return matches[0];
}

function _list(all) {
  for (const [index, item] of _items().entries()) {
    const status = item.values['Status'];
    if (!all && status === 'Status::Done') {
      continue;
    }
    const columns = [
      index + 1,
      item.id,
      item.ref,
      _short(status),
      _short(item.values['App']),
      item.values['Module'] ?? '-',
      _short(item.values['Priority']),
      _short(item.values['Size']),
      item.title,
    ];
    console.log(columns.join('\t'));
  }
}

function _fields() {
  for (const field of _project().fields.nodes.filter((node) => node.options)) {
    console.log(`${field.name}: ${field.options.map((option) => option.name).join(' | ')}`);
  }
}

function _add(url) {
  const project = _project();
  const contentId = JSON.parse(_gh(['api', `repos/${_contentPath(url)}`])).node_id;
  const data = _graphql(
    `mutation($project: ID!, $content: ID!) {
      addProjectV2ItemById(input: { projectId: $project, contentId: $content }) { item { id } }
    }`,
    { project: project.id, content: contentId },
  );
  console.log(data.addProjectV2ItemById.item.id);
}

function _contentPath(url) {
  const match = /github\.com\/([^/]+\/[^/]+)\/(issues|pull)\/(\d+)/.exec(url);
  if (!match) {
    throw new Error(`${url} is not an issue or pull request URL`);
  }
  return `${match[1]}/${match[2] === 'pull' ? 'pulls' : 'issues'}/${match[3]}`;
}

function _addDraft(title, file) {
  const project = _project();
  const data = _graphql(
    `mutation($project: ID!, $title: String!, $body: String!) {
      addProjectV2DraftIssue(input: { projectId: $project, title: $title, body: $body }) { projectItem { id } }
    }`,
    { project: project.id, title, body: readFileSync(file, 'utf8') },
  );
  console.log(data.addProjectV2DraftIssue.projectItem.id);
}

function _set(ref, assignments) {
  const project = _project();
  const itemId = _itemId(ref);
  for (const assignment of assignments) {
    const [name, wanted] = assignment.split('=');
    const field = project.fields.nodes.find(
      (node) => node.name?.toLowerCase() === name.toLowerCase(),
    );
    if (!field?.options || !wanted) {
      throw new Error(`${assignment}: expected Field=Option, with a single-select field`);
    }
    const option = _option(field, wanted);
    _graphql(
      `mutation($project: ID!, $item: ID!, $field: ID!, $option: String!) {
        updateProjectV2ItemFieldValue(input: { projectId: $project, itemId: $item, fieldId: $field, value: { singleSelectOptionId: $option } }) { projectV2Item { id } }
      }`,
      { project: project.id, item: itemId, field: field.id, option: option.id },
    );
    console.log(`${field.name}: ${option.name}`);
  }
}

function _move(ref, afterRef) {
  const project = _project();
  const itemId = _itemId(ref);
  const variables = { project: project.id, item: itemId };
  if (afterRef !== 'top') {
    variables.after = _itemId(afterRef);
  }
  _graphql(
    `mutation($project: ID!, $item: ID!, $after: ID) {
      updateProjectV2ItemPosition(input: { projectId: $project, itemId: $item, afterId: $after }) { clientMutationId }
    }`,
    variables,
  );
  console.log(afterRef === 'top' ? `${ref} is first` : `${ref} is after ${afterRef}`);
}

const [command, ...args] = process.argv.slice(2);
const _COMMANDS = {
  list: () => _list(args.includes('--all')),
  fields: () => _fields(),
  add: () => _add(args[0]),
  'add-draft': () => _addDraft(args[0], args[1]),
  set: () => _set(args[0], args.slice(1)),
  move: () => _move(args[0], args[1]),
};
if (!_COMMANDS[command]) {
  console.error(
    'Usage: node app/scripts/project.mjs list [--all] | fields | add <url> | add-draft <title> <file> | set <item> Field=Option… | move <item> <after|top>',
  );
  process.exit(1);
}
_COMMANDS[command]();
