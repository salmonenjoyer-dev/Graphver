import mermaid from 'mermaid';

const params = new URLSearchParams(location.search);
if (params.get('theme') === 'light') document.documentElement.dataset.theme = 'light';
if (params.get('panel') === 'library') document.querySelector('.app').dataset.panel = 'library';

/* The example source, tokenised the way the Monarch grammar would paint it. */
const LINES = [
  [['comment', '-- a small storefront schema']],
  [],
  [['kw', 'CREATE TABLE'], ['txt', ' '], ['name', 'customers'], ['punct', ' (']],
  [['txt', '  '], ['name', 'id'], ['txt', '          '], ['type', 'integer'], ['txt', ' '], ['con', 'PRIMARY KEY'], ['punct', ',']],
  [['txt', '  '], ['name', 'email'], ['txt', '       '], ['type', 'varchar'], ['punct', '('], ['num', '255'], ['punct', ')'], ['txt', ' '], ['con', 'NOT NULL'], ['punct', ',']],
  [['txt', '  '], ['name', 'created_at'], ['txt', '  '], ['type', 'timestamptz']],
  [['punct', ');']],
  [],
  [['kw', 'CREATE TABLE'], ['txt', ' '], ['name', 'orders'], ['punct', ' (']],
  [['txt', '  '], ['name', 'id'], ['txt', '           '], ['type', 'integer'], ['txt', ' '], ['con', 'PRIMARY KEY'], ['punct', ',']],
  [['txt', '  '], ['name', 'customer_id'], ['txt', '  '], ['type', 'integer'], ['txt', ' '], ['con', 'NOT NULL'], ['txt', ' '], ['con', 'REFERENCES'], ['txt', ' '], ['name', 'customers'], ['punct', '('], ['name', 'id'], ['punct', ')'], ['punct', ',']],
  [['txt', '  '], ['name', 'total_cents'], ['txt', '  '], ['type', 'integer'], ['txt', ' '], ['con', 'NOT NULL']],
  [['punct', ');']],
  [],
  [['kw', 'CREATE TABLE'], ['txt', ' '], ['name', 'order_items'], ['punct', ' (']],
  [['txt', '  '], ['name', 'order_id'], ['txt', '   '], ['type', 'integer'], ['txt', ' '], ['con', 'REFERENCES'], ['txt', ' '], ['name', 'orders'], ['punct', '('], ['name', 'id'], ['punct', ')'], ['punct', ',']],
  [['txt', '  '], ['name', 'sku'], ['txt', '        '], ['type', 'varchar'], ['punct', '('], ['num', '64'], ['punct', ')'], ['punct', ',']],
  [['txt', '  '], ['name', 'quantity'], ['txt', '   '], ['type', 'integer']],
  [['punct', ');']],
];

const ACTIVE = 10;

const code = document.getElementById('code');
for (const [index, tokens] of LINES.entries()) {
  const row = document.createElement('div');
  row.className = 'row';
  if (index === ACTIVE) row.dataset.active = 'true';
  const num = document.createElement('span');
  num.className = 'ln';
  num.textContent = String(index + 1);
  const text = document.createElement('span');
  text.className = 'tx';
  for (const [kind, value] of tokens) {
    const span = document.createElement('span');
    span.className = kind;
    span.textContent = value;
    text.appendChild(span);
  }
  row.append(num, text);
  code.appendChild(row);
}

/* What the SQL reader hands to Mermaid: three tables, two references. */
const SOURCE = `erDiagram
  CUSTOMERS {
    integer id PK
    varchar email
    timestamptz created_at
  }
  ORDERS {
    integer id PK
    integer customer_id FK
    integer total_cents
  }
  ORDER_ITEMS {
    integer order_id FK
    varchar sku
    integer quantity
  }
  CUSTOMERS ||--o{ ORDERS : places
  ORDERS ||--o{ ORDER_ITEMS : contains`;

mermaid.initialize({
  startOnLoad: false,
  theme: 'base',
  fontFamily: 'Archivo, sans-serif',
  themeVariables: {
    fontSize: '13px',
    fontFamily: 'Archivo, sans-serif',
    primaryColor: '#ffffff',
    primaryTextColor: '#131917',
    primaryBorderColor: '#2b3733',
    secondaryColor: '#f1f1e8',
    tertiaryColor: '#fafaf4',
    mainBkg: '#ffffff',
    nodeBorder: '#2b3733',
    textColor: '#131917',
    lineColor: '#5b6761',
    edgeLabelBackground: '#fafaf4',
  },
  er: { useMaxWidth: true, entityPadding: 14, minEntityWidth: 96, minEntityHeight: 60, fontSize: 12 },
});

window.__mermaid = mermaid;

const host = document.getElementById('diagram');
const { svg } = await mermaid.render('graphver-mock', SOURCE);
host.innerHTML = svg;

const art = host.querySelector('svg');
if (art) {
  art.removeAttribute('width');
  art.removeAttribute('height');
  art.removeAttribute('style');
  art.setAttribute('preserveAspectRatio', 'xMidYMid meet');
}

await document.fonts.ready;
requestAnimationFrame(() => requestAnimationFrame(() => (window.__mockReady = true)));
