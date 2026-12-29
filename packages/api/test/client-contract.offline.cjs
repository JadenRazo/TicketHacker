// Runs the clients' own code against the API's real DTOs, pipe settings and
// services. No Nest application, database or network is started here.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const querystring = require('node:querystring');
const ts = require('typescript');
require('ts-node').register({ transpileOnly: true, project: path.resolve(__dirname, '../tsconfig.json') });
const { ValidationPipe } = require('@nestjs/common');
const { Channel } = require('@prisma/client');
const { validationPipeOptions } = require('../src/common/validation-pipe-options.ts');
const { CreateMessageDto } = require('../src/message/dto/create-message.dto.ts');
const { TicketFiltersDto } = require('../src/ticket/dto/ticket-filters.dto.ts');
const { WidgetService } = require('../src/widget/widget.service.ts');
const { loader } = require('./offline-loader.cjs');

const accept = (value, metatype, type = 'body') => new ValidationPipe(validationPipeOptions).transform(value, { type, metatype });
const overHttp = value => JSON.parse(JSON.stringify(value));
const dashboard = path.resolve(__dirname, '../../dashboard/src');
function sourceFile(relative) {
  const file = path.join(dashboard, relative);
  return ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}
function find(source, match) {
  const found = [];
  (function visit(node) { if (match(node)) found.push(node); ts.forEachChild(node, visit); })(source);
  return found;
}
function run(source, node, env) {
  const code = node.getText(source).replace(/^export /, '');
  return vm.runInNewContext(ts.transpileModule(`(${code})`, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText, env);
}
const variable = (source, name) => find(source, n => ts.isVariableDeclaration(n) && n.name.getText(source) === name)[0].initializer;
const declared = (source, name, env) => run(source, find(source, n => ts.isFunctionDeclaration(n) && n.name?.text === name)[0], env);

const page = sourceFile('pages/TicketDetailPage.tsx');
const toMessageContent = fs.existsSync(path.join(dashboard, 'lib/message-content.ts'))
  ? loader(dashboard)('lib/message-content.ts').toMessageContent : undefined;
// Press Send with the page's own handler and mutation; returns the request body.
async function send({ text, html, messageType = 'TEXT', attachments = [] }) {
  let submitted, body;
  run(page, variable(page, 'handleSendMessage'), { toMessageContent, messageType, pendingAttachments: attachments,
    editor: { getText: () => text, getHTML: () => html }, createMessageMutation: { mutate: data => { submitted = data; } } })();
  if (!submitted) return undefined;
  const mutationFn = variable(page, 'createMessageMutation').arguments[0].properties.find(p => p.name.getText(page) === 'mutationFn').initializer;
  await run(page, mutationFn, { id: 'ticket-a', createMessage: async (_id, data) => { body = overHttp(data); } })(submitted);
  return body;
}

for (const messageType of ['TEXT', 'NOTE']) test(`the API accepts what the dashboard sends: ${messageType}`, async () => {
  const id = '7f0c8a52-4f0e-4d3c-9a43-0f6f1f7c2b11';
  const body = await send({ text: 'Hello\n\nWorld', html: '<p>Hello</p><p>World</p>', messageType, attachments: [{ id }] });
  const dto = await accept(body, CreateMessageDto);
  assert.deepEqual({ ...dto }, { contentText: 'Hello\n\nWorld', contentHtml: '<p>Hello</p><p>World</p>', messageType, attachmentIds: [id] });
});
test('a list becomes readable plain text', async () => {
  const body = await send({ text: '\n\n\n\nOne\n\n\n\nTwo', html: '<ul><li><p>One</p></li><li><p>Two</p></li></ul>' });
  assert.equal(body.contentText, 'One\n\nTwo');
});
for (const [text, html] of [['', '<p></p>'], ['   ', '<p>   </p>'], ['\n\n', '<p></p><p></p>'], ['\n', '<p><br></p>']]) {
  test(`an empty editor sends nothing: ${html}`, async () => assert.equal(await send({ text, html }), undefined));
}

test('a plain text message is shown as text, not as HTML', () => {
  const React = { createElement: (type, props, ...children) => ({ type, props, children }) };
  const show = message => declared(page, 'MessageContent', { React, clsx: (...names) => names.join(' ') })({ message, className: '' });
  const hostile = '<img src=x onerror=alert(1)>\nSecond line';
  for (const contentHtml of [null, undefined, '']) {
    const shown = show({ contentText: hostile, contentHtml });
    assert.equal(shown.props.dangerouslySetInnerHTML, undefined);
    assert.deepEqual(shown.children, [hostile]); assert.match(shown.props.className, /whitespace-pre-wrap/);
  }
  assert.equal(show({ contentText: 'Hi', contentHtml: '<p>Hi</p>' }).props.dangerouslySetInnerHTML.__html, '<p>Hi</p>');
  for (const use of find(page, n => ts.isJsxAttribute(n) && n.name.getText(page) === 'dangerouslySetInnerHTML')) assert.doesNotMatch(use.getText(page), /contentText/);
});

const api = sourceFile('lib/api.ts');
async function ticketFilters(params) {
  let url;
  await declared(api, 'getTickets', { URLSearchParams, SORT_MAP: {}, fetchAPI: async endpoint => { url = endpoint; return { data: [], nextCursor: null }; } })(params);
  // Express 5 reads a query string with node:querystring unless told otherwise.
  return accept({ ...querystring.parse(url.split('?')[1]) }, TicketFiltersDto, 'query');
}
test('the API accepts the ticket list filters of the dashboard', async () => {
  const one = await ticketFilters({ status: ['OPEN'], limit: 50 });
  assert.deepEqual(one.status, ['OPEN']); assert.equal(one.limit, 50); assert.equal(one.priority, undefined);
  const many = await ticketFilters({ status: ['OPEN', 'PENDING'], priority: ['HIGH', 'URGENT'], channel: ['EMAIL', 'CHAT_WIDGET'] });
  assert.deepEqual([many.status, many.priority, many.channel], [['OPEN', 'PENDING'], ['HIGH', 'URGENT'], ['EMAIL', 'CHAT_WIDGET']]);
  assert.deepEqual((await accept({ status: ['OPEN', 'CLOSED'] }, TicketFiltersDto, 'query')).status, ['OPEN', 'CLOSED']);
  await assert.rejects(() => ticketFilters({ status: ['OPEN', 'UNKNOWN'] }), error => error.getStatus() === 400);
});
test('the dashboard accepts an answer without a body', async () => {
  const call = response => declared(api, 'fetchAPI', { API_URL: '', localStorage: { getItem: () => null }, fetch: async () => response })('/webhooks/w', { method: 'DELETE' });
  assert.equal(await call(new Response(null, { status: 204 })), undefined);
  assert.deepEqual(await call(Response.json({ id: 'w' })), { id: 'w' });
});

const settingsPage = sourceFile('pages/SettingsPage.tsx');
const widgetService = db => new WidgetService(db, { sign: () => 'token' }, { emit() {} });
const initWidget = settings => widgetService({ tenant: { findUnique: async () => ({ id: 'tenant-a', name: 'A', slug: 'a', settings }) } }).init('tenant-a');
test('the widget settings are saved where the API reads them', async () => {
  let settings = { widget: { primaryColor: '#123456' } };
  const updates = find(settingsPage, n => ts.isCallExpression(n) && n.expression.getText(settingsPage) === 'updateSettings' && /greeting|position/i.test(n.getText(settingsPage)));
  assert.equal(updates.length, 2);
  for (const update of updates) {
    const value = /greeting/i.test(update.getText(settingsPage)) ? 'Welcome' : 'bottom-left';
    run(settingsPage, update, { settings, e: { target: { value } }, updateSettings: (key, next) => { settings = { ...settings, [key]: next }; } });
  }
  const { widget } = await initWidget(settings);
  assert.deepEqual([widget.greeting, widget.position, widget.primaryColor], ['Welcome', 'bottom-left', '#123456']);
});
test('a routing rule offers only channels that a ticket can have', () => {
  const select = find(settingsPage, n => ts.isJsxElement(n) && n.openingElement.getText(settingsPage).startsWith('<select') && n.openingElement.getText(settingsPage).includes('value={rule.conditions.channel'))[0];
  const values = [...select.getText(settingsPage).matchAll(/<option value="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(values.sort(), Object.values(Channel).sort());
});

test('the widget reads the fields that the API returns', async t => {
  const rows = [
    { id: 'm1', direction: 'INBOUND', contentText: 'Help', contentHtml: null, messageType: 'TEXT', createdAt: new Date(0), sender: null },
    { id: 'm2', direction: 'OUTBOUND', contentText: 'Internal', contentHtml: null, messageType: 'NOTE', createdAt: new Date(1), sender: { name: 'Ann' } },
    { id: 'm3', direction: 'OUTBOUND', contentText: 'Hello\n\nWorld', contentHtml: '<p>Hello</p><p>World</p>', messageType: 'TEXT', createdAt: new Date(2), sender: { name: 'Ann' } },
  ];
  const service = widgetService({ ticket: { findFirst: async () => ({ id: 'ticket-a', status: 'OPEN' }) },
    message: { findMany: async () => rows, create: async ({ data }) => ({ id: 'm4', createdAt: new Date(3), ...data }) } });
  let answer; const realFetch = globalThis.fetch; t.after(() => { globalThis.fetch = realFetch; });
  globalThis.fetch = async () => Response.json(answer);
  const widget = loader(path.resolve(__dirname, '../../widget/src'))('api.ts');

  answer = await initWidget({});
  const config = await widget.initWidget('tenant-a');
  assert.equal(config.greeting, 'Hi! How can we help you today?'); assert.deepEqual(config.preChatFields.map(f => f.name), ['name', 'email']);

  answer = await service.getMessages('tenant-a', 'ticket-a');
  const seen = (await widget.getMessages('ticket-a', 'token')).map(m => [m.id, m.content, m.isAgent, m.senderName]);
  assert.deepEqual(seen, [['m1', 'Help', false, undefined], ['m3', 'Hello\n\nWorld', true, 'Ann']]);

  answer = await service.sendMessage('tenant-a', 'ticket-a', 'contact-a', 'Thanks');
  const sent = await widget.sendMessage('ticket-a', 'token', 'Thanks');
  assert.deepEqual([sent.id, sent.content, sent.isAgent], ['m4', 'Thanks', false]);
});
