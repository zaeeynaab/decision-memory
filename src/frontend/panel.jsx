import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  Heading,
  Inline,
  Label,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  TextArea,
  Textfield,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const cardStyle = xcss({
  padding: 'space.150',
  borderRadius: 'border.radius',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
});

function DecisionCard({ d, issueKey, onAck }) {
  const [busy, setBusy] = useState(false);
  const conflict = d.kind === 'conflict';
  return (
    <Box xcss={cardStyle}>
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance={conflict ? 'removed' : 'default'}>{conflict ? 'Conflicts' : 'Related'}</Lozenge>
          <Text weight="bold">
            {d.id}: {d.title}
          </Text>
        </Inline>
        <Text>{d.decision}</Text>
        {d.rationale ? <Text color="color.text.subtle">Why: {d.rationale}</Text> : null}
        <Text size="small" color="color.text.subtlest">
          {d.reason} Decided {d.decidedOn}
          {d.decidedBy ? ` by ${d.decidedBy}` : ''}.
        </Text>
        <Inline space="space.100" alignBlock="center">
          {d.source ? (
            <Link href={d.source} openNewTab>
              Open source
            </Link>
          ) : null}
          {conflict ? (
            <Button
              appearance="subtle"
              isDisabled={busy}
              onClick={async () => {
                setBusy(true);
                await onAck(d.id);
                setBusy(false);
              }}
            >
              This is an intentional revisit
            </Button>
          ) : null}
        </Inline>
      </Stack>
    </Box>
  );
}

function LogForm({ onDone, onCancel }) {
  const [title, setTitle] = useState('');
  const [decision, setDecision] = useState('');
  const [rationale, setRationale] = useState('');
  const [rejected, setRejected] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const submit = async () => {
    if (!title.trim() && !decision.trim()) {
      setMsg({ appearance: 'error', text: 'Add a title or the decision.' });
      return;
    }
    setBusy(true);
    const res = await invoke('logFromIssue', { title, decision, rationale, rejectedOptions: rejected });
    setBusy(false);
    if (res.created) onDone(`Logged ${res.decision.id}.`);
    else setMsg({ appearance: 'warning', text: `Already in the log as ${res.duplicateOf}.` });
  };

  return (
    <Stack space="space.100">
      <Heading size="xsmall">Log a decision made in this issue</Heading>
      {msg ? <SectionMessage appearance={msg.appearance}><Text>{msg.text}</Text></SectionMessage> : null}
      <Label labelFor="dm-title">Title</Label>
      <Textfield id="dm-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Use a relational database for the user service" />
      <Label labelFor="dm-decision">What was decided</Label>
      <TextArea id="dm-decision" value={decision} onChange={(e) => setDecision(e.target.value)} placeholder="We will use a relational database instead of a document database…" />
      <Label labelFor="dm-why">Why</Label>
      <TextArea id="dm-why" value={rationale} onChange={(e) => setRationale(e.target.value)} placeholder="Billing needs multi-row transactions." />
      <Label labelFor="dm-rejected">Options ruled out (comma separated)</Label>
      <Textfield id="dm-rejected" value={rejected} onChange={(e) => setRejected(e.target.value)} placeholder="document database, key-value store" />
      <ButtonGroup>
        <Button appearance="primary" onClick={submit} isDisabled={busy}>
          Save decision
        </Button>
        <Button appearance="subtle" onClick={onCancel}>
          Cancel
        </Button>
      </ButtonGroup>
    </Stack>
  );
}

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = async () => {
    try {
      setData(await invoke('issuePanel'));
    } catch (e) {
      setError(String(e.message || e));
    }
  };
  useEffect(() => {
    load();
  }, []);

  if (error) return <SectionMessage appearance="error"><Text>Could not load decisions: {error}</Text></SectionMessage>;
  if (!data) return <Spinner label="Checking the decision log" />;

  const conflicts = data.matches.filter((m) => m.kind === 'conflict');
  const related = data.matches.filter((m) => m.kind === 'related');

  const ack = async (decisionId) => {
    await invoke('acknowledge', { issueKey: data.issueKey, decisionId });
    setNotice(`Marked as an intentional revisit of ${decisionId}. The decision's history now links to ${data.issueKey}.`);
    await load();
  };

  return (
    <Stack space="space.150">
      {notice ? <SectionMessage appearance="success"><Text>{notice}</Text></SectionMessage> : null}
      {conflicts.length ? (
        <SectionMessage appearance="warning" title="This issue may reopen a past decision">
          <Text>Check the decision below before starting work, or mark it as an intentional revisit.</Text>
        </SectionMessage>
      ) : null}
      {data.matches.length === 0 ? (
        <Text color="color.text.subtle">{data.acknowledged.length || (data.loggedHere && data.loggedHere.length) ? 'No other past decisions relate to this issue.' : 'No past decisions relate to this issue.'}</Text>
      ) : null}
      {[...conflicts, ...related].map((d) => (
        <DecisionCard key={d.id} d={d} issueKey={data.issueKey} onAck={ack} />
      ))}
      {data.acknowledged.length ? (
        <Text size="small" color="color.text.subtlest">
          Intentional revisits: {data.acknowledged.join(', ')}
        </Text>
      ) : null}
      {data.loggedHere && data.loggedHere.length ? (
        <Text size="small" color="color.text.subtlest">
          Decisions logged from this issue: {data.loggedHere.join(', ')}
        </Text>
      ) : null}
      {showForm ? (
        <LogForm
          onCancel={() => setShowForm(false)}
          onDone={async (m) => {
            setShowForm(false);
            setNotice(m);
            await load();
          }}
        />
      ) : (
        <Box>
          <Button onClick={() => setShowForm(true)}>Log a decision from this issue</Button>
        </Box>
      )}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
