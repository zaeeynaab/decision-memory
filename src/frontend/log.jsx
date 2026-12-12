import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Label,
  Link,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const STATUS_LOZENGE = { active: 'success', superseded: 'removed', revisited: 'moved' };

function NewDecisionModal({ onClose, onSaved }) {
  const [f, setF] = useState({ title: '', decision: '', rationale: '', rejectedOptions: '', decidedBy: '', decidedOn: '', sourceUrl: '', tags: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async () => {
    if (!f.title.trim() && !f.decision.trim()) return setMsg('Add a title or the decision.');
    setBusy(true);
    const res = await invoke('createDecision', f);
    setBusy(false);
    if (res.created) onSaved(`Logged ${res.decision.id}: ${res.decision.title}`);
    else setMsg(`Already in the log as ${res.duplicateOf}.`);
  };

  return (
    <Modal onClose={onClose}>
      <ModalHeader>
        <ModalTitle>Log a decision</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.100">
          {msg ? <SectionMessage appearance="warning"><Text>{msg}</Text></SectionMessage> : null}
          <Label labelFor="t">Title</Label>
          <Textfield id="t" value={f.title} onChange={set('title')} />
          <Label labelFor="d">What was decided</Label>
          <TextArea id="d" value={f.decision} onChange={set('decision')} />
          <Label labelFor="r">Why</Label>
          <TextArea id="r" value={f.rationale} onChange={set('rationale')} />
          <Label labelFor="x">Options ruled out (comma separated)</Label>
          <Textfield id="x" value={f.rejectedOptions} onChange={set('rejectedOptions')} />
          <Inline space="space.100">
            <Stack space="space.050">
              <Label labelFor="by">Decided by</Label>
              <Textfield id="by" value={f.decidedBy} onChange={set('decidedBy')} />
            </Stack>
            <Stack space="space.050">
              <Label labelFor="on">Decided on (YYYY-MM-DD)</Label>
              <Textfield id="on" value={f.decidedOn} onChange={set('decidedOn')} />
            </Stack>
          </Inline>
          <Label labelFor="src">Source link</Label>
          <Textfield id="src" value={f.sourceUrl} onChange={set('sourceUrl')} />
          <Label labelFor="tags">Tags (comma separated)</Label>
          <Textfield id="tags" value={f.tags} onChange={set('tags')} />
        </Stack>
      </ModalBody>
      <ModalFooter>
        <ButtonGroup>
          <Button appearance="subtle" onClick={onClose}>Cancel</Button>
          <Button appearance="primary" onClick={save} isDisabled={busy}>Save</Button>
        </ButtonGroup>
      </ModalFooter>
    </Modal>
  );
}

function DetailModal({ id, onClose, onChanged }) {
  const [d, setD] = useState(null);
  const [replacedBy, setReplacedBy] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => {
    invoke('getDecision', { id }).then(setD);
  }, [id]);
  return (
    <Modal onClose={onClose} width="large">
      <ModalHeader>
        <ModalTitle>{d ? `${d.id}: ${d.title}` : id}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        {!d ? (
          <Spinner />
        ) : (
          <Stack space="space.150">
            <Inline space="space.100">
              <Lozenge appearance={STATUS_LOZENGE[d.status] || 'default'}>{d.status}</Lozenge>
              <Text>Decided {d.decidedOn}{d.decidedBy ? ` by ${d.decidedBy}` : ''}</Text>
            </Inline>
            <Text>{d.decision}</Text>
            {d.rationale ? <Text>Why: {d.rationale}</Text> : null}
            {d.rejectedOptions ? <Text>Ruled out: {d.rejectedOptions.join(', ')}</Text> : null}
            {d.supersededBy ? <Text>Replaced by {d.supersededBy}</Text> : null}
            {d.source ? <Link href={d.source} openNewTab>Open source</Link> : null}
            <Heading size="xxsmall">History</Heading>
            {(d.history || []).map((h, i) => (
              <Text key={i} size="small">
                {h.at.slice(0, 10)}: {h.event}
                {h.note ? ` (${h.note})` : ''}
              </Text>
            ))}
            {d.status === 'active' ? (
              <Stack space="space.050">
                <Heading size="xxsmall">Mark as superseded</Heading>
                <Label labelFor="rb">Replaced by (decision ID, optional)</Label>
                <Textfield id="rb" value={replacedBy} onChange={(e) => setReplacedBy(e.target.value)} />
                <Label labelFor="rs">Reason</Label>
                <Textfield id="rs" value={reason} onChange={(e) => setReason(e.target.value)} />
                <Box>
                  <Button
                    appearance="warning"
                    onClick={async () => {
                      await invoke('supersede', { id: d.id, replacedBy: replacedBy || null, reason });
                      onChanged(`${d.id} marked as superseded.`);
                    }}
                  >
                    Supersede
                  </Button>
                </Box>
              </Stack>
            ) : null}
          </Stack>
        )}
      </ModalBody>
      <ModalFooter>
        <Button onClick={onClose}>Close</Button>
      </ModalFooter>
    </Modal>
  );
}

function ImportPanel({ onImported }) {
  const [space, setSpace] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const res = await invoke('importConfluence', { spaceKey: space.trim() || undefined });
      setResult(res);
      if (res.imported && res.imported.length) onImported();
    } catch (e) {
      setResult({ error: String(e.message || e) });
    }
    setBusy(false);
  };
  return (
    <Stack space="space.100">
      <Text>
        Scan Confluence for decisions: native decision items, "Decision:" lines, and sentences like "we decided to…". Re-running is safe: anything already imported is skipped. New and edited pages are also scanned automatically every few minutes.
      </Text>
      <Label labelFor="space">Space key (optional, blank for all spaces)</Label>
      <Textfield id="space" value={space} onChange={(e) => setSpace(e.target.value)} placeholder="ENG" />
      <Box>
        <Button appearance="primary" onClick={run} isDisabled={busy}>
          {busy ? 'Scanning…' : 'Import decisions from Confluence'}
        </Button>
      </Box>
      {result && result.error ? <SectionMessage appearance="error"><Text>{result.error}</Text></SectionMessage> : null}
      {result && !result.error ? (
        <SectionMessage appearance="success" title={`Imported ${result.imported.length} new decision(s)`}>
          <Text>
            Scanned {result.pagesScanned} page(s), found {result.candidatesSeen} decision statement(s)
            {result.duplicates.length ? `, ${result.duplicates.length} already in the log` : ''}.
          </Text>
          {result.imported.map((i) => (
            <Text key={i.id}>
              {i.id}: {i.title} (from "{i.page}")
            </Text>
          ))}
        </SectionMessage>
      ) : null}
    </Stack>
  );
}

function CheckPanel() {
  const [text, setText] = useState('');
  const [res, setRes] = useState(null);
  return (
    <Stack space="space.100">
      <Text>Paste a proposal, RFC summary or ticket draft to see which past decisions it touches.</Text>
      <TextArea value={text} onChange={(e) => setText(e.target.value)} placeholder="Let's move the user service to a document database so profile reads are faster" />
      <Box>
        <Button appearance="primary" onClick={async () => setRes(await invoke('checkText', { text }))}>Check</Button>
      </Box>
      {res && res.length === 0 ? <Text>No past decisions relate to this.</Text> : null}
      {(res || []).map((m) => (
        <SectionMessage key={m.id} appearance={m.kind === 'conflict' ? 'warning' : 'information'} title={`${m.id}: ${m.title}`}>
          <Text>{m.decision}</Text>
          <Text size="small">{m.reason}</Text>
        </SectionMessage>
      ))}
    </Stack>
  );
}

function App() {
  const [rows, setRows] = useState(null);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = async (q = query) => {
    const res = await invoke('listDecisions', { query: q });
    setRows(res.decisions);
  };
  useEffect(() => {
    load('');
  }, []);

  const head = {
    cells: [
      { key: 'id', content: 'ID', isSortable: true, width: 8 },
      { key: 'title', content: 'Decision', isSortable: true, width: 46 },
      { key: 'status', content: 'Status', width: 12 },
      { key: 'on', content: 'Decided', isSortable: true, width: 14 },
      { key: 'by', content: 'By', width: 20 },
    ],
  };
  const tableRows = (rows || []).map((d) => ({
    key: d.id,
    cells: [
      { key: d.id, content: d.id },
      { key: d.title, content: <Button appearance="subtle" onClick={() => setOpenId(d.id)}>{d.title}</Button> },
      { key: d.status, content: <Lozenge appearance={STATUS_LOZENGE[d.status] || 'default'}>{d.status}</Lozenge> },
      { key: d.decidedOn || '', content: d.decidedOn || '' },
      { key: d.decidedBy || '', content: d.decidedBy || '' },
    ],
  }));

  return (
    <Stack space="space.200">
      <Heading size="large">Decision Memory</Heading>
      <Text>Every decision your team made, why, and what it ruled out, so nobody re-argues it by accident.</Text>
      {notice ? <SectionMessage appearance="success"><Text>{notice}</Text></SectionMessage> : null}
      <Tabs id="dm-tabs">
        <TabList>
          <Tab>Decision log</Tab>
          <Tab>Import from Confluence</Tab>
          <Tab>Check a proposal</Tab>
        </TabList>
        <TabPanel>
          <Stack space="space.150">
            <Inline space="space.100" alignBlock="end">
              <Textfield value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search decisions" />
              <Button onClick={() => load()}>Search</Button>
              <Button appearance="primary" onClick={() => setCreating(true)}>Log a decision</Button>
            </Inline>
            {!rows ? (
              <Spinner />
            ) : rows.length === 0 ? (
              <EmptyState header="No decisions yet" description="Log one, import from Confluence, or ask the Decision Keeper agent in Rovo." />
            ) : (
              <DynamicTable head={head} rows={tableRows} rowsPerPage={15} />
            )}
          </Stack>
        </TabPanel>
        <TabPanel>
          <ImportPanel onImported={() => load('')} />
        </TabPanel>
        <TabPanel>
          <CheckPanel />
        </TabPanel>
      </Tabs>
      <ModalTransition>
        {creating ? (
          <NewDecisionModal
            onClose={() => setCreating(false)}
            onSaved={async (m) => {
              setCreating(false);
              setNotice(m);
              await load('');
            }}
          />
        ) : null}
        {openId ? (
          <DetailModal
            id={openId}
            onClose={() => setOpenId(null)}
            onChanged={async (m) => {
              setOpenId(null);
              setNotice(m);
              await load('');
            }}
          />
        ) : null}
      </ModalTransition>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
