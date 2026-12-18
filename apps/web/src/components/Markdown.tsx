import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, IconButton, Link, Skeleton, Stack, Tab, Tabs, TextField, Tooltip, useMediaQuery, useTheme } from '@mui/material';
import FormatBoldRounded from '@mui/icons-material/FormatBoldRounded';
import FormatItalicRounded from '@mui/icons-material/FormatItalicRounded';
import CodeRounded from '@mui/icons-material/CodeRounded';
import TitleRounded from '@mui/icons-material/TitleRounded';
import FormatListBulletedRounded from '@mui/icons-material/FormatListBulletedRounded';
import LinkRounded from '@mui/icons-material/LinkRounded';
import AccountTreeRounded from '@mui/icons-material/AccountTreeRounded';
import ChecklistRounded from '@mui/icons-material/ChecklistRounded';
import ContentCopyRounded from '@mui/icons-material/ContentCopyRounded';

const CodeBlock = lazy(() => import('./CodeBlock'));

function Mermaid({ code }: { code: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const theme = useTheme();
  useEffect(() => {
    let cancelled = false;
    import('mermaid').then(async ({ default: mermaid }) => {
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: theme.palette.mode === 'dark' ? 'dark' : 'default' });
      try {
        const { svg } = await mermaid.render(`m${id}`, code);
        if (!cancelled && ref.current) ref.current.innerHTML = svg; // mermaid 'strict' output is sanitised
        setError(null);
      } catch (e) {
        if (!cancelled) setError((e as Error).message?.split('\n')[0] ?? 'Invalid diagram');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [code, id, theme.palette.mode]);
  if (error) return <Alert severity="warning">Diagram error: {error}</Alert>;
  return <Box ref={ref} sx={{ my: 2, overflowX: 'auto', '& svg': { maxWidth: '100%', height: 'auto' } }} aria-label="Diagram" role="img" />;
}

/** [[Note Title]] → link to the note by title. */
const wikify = (md: string) => md.replace(/\[\[([^\]\n]{1,200})\]\]/g, (_, t: string) => `[${t}](/notes?title=${encodeURIComponent(t.trim())})`);

export function Markdown({ children, compact }: { children: string | null | undefined; compact?: boolean }) {
  if (!children?.trim()) return null;
  return (
    <Box
      className="markdown"
      sx={{
        fontSize: compact ? 14 : 15,
        lineHeight: 1.7,
        wordBreak: 'break-word',
        '& h1, & h2, & h3': { mt: 2.5, mb: 1, lineHeight: 1.3 },
        '& h1': { fontSize: '1.4rem' },
        '& h2': { fontSize: '1.2rem' },
        '& h3': { fontSize: '1.05rem' },
        '& p': { my: 1 },
        '& ul, & ol': { pl: 3 },
        '& blockquote': { borderLeft: 3, borderColor: 'primary.main', m: 0, pl: 2, color: 'text.secondary' },
        '& table': { borderCollapse: 'collapse', width: '100%', display: 'block', overflowX: 'auto' },
        '& th, & td': { border: 1, borderColor: 'divider', px: 1, py: 0.5 },
        '& :not(pre) > code': { bgcolor: 'action.hover', px: 0.6, py: 0.1, borderRadius: 1, fontSize: '0.88em' },
        '& img': { maxWidth: '100%' },
        '& input[type=checkbox]': { mr: 1 },
      }}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          a: ({ href, children: c }) =>
            href?.startsWith('/') ? (
              <Link component={RouterLink} to={href}>
                {c}
              </Link>
            ) : (
              <Link href={href} target="_blank" rel="noopener noreferrer">
                {c}
              </Link>
            ),
          code: ({ className, children: c }) => {
            const lang = /language-(\w+)/.exec(className ?? '')?.[1];
            const text = String(c ?? '').replace(/\n$/, '');
            if (lang === 'mermaid') return <Mermaid code={text} />;
            if (!lang && !text.includes('\n')) return <code>{c}</code>;
            return (
              <Suspense fallback={<Skeleton variant="rounded" height={80} />}>
                <CodeBlock code={text} language={lang ?? 'text'} />
              </Suspense>
            );
          },
          pre: ({ children: c }) => <>{c}</>,
        }}
      >
        {wikify(children)}
      </ReactMarkdown>
    </Box>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Tooltip title={copied ? 'Copied' : 'Copy'}>
      <IconButton
        size="small"
        aria-label="Copy code"
        onClick={() => {
          void navigator.clipboard?.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }}
      >
        <ContentCopyRounded fontSize="small" />
      </IconButton>
    </Tooltip>
  );
}

const SNIPPETS: Record<string, [string, string]> = {
  bold: ['**', '**'],
  italic: ['_', '_'],
  code: ['```ts\n', '\n```'],
  heading: ['## ', ''],
  list: ['- ', ''],
  task: ['- [ ] ', ''],
  link: ['[', '](https://)'],
  mermaid: ['```mermaid\nflowchart LR\n  Client --> API --> DB[(Database)]\n', '\n```'],
};

/** Markdown editor with toolbar and live preview (side by side on wide screens). */
export function MarkdownEditor({ value, onChange, minRows = 10, label = 'Markdown', placeholder }: { value: string; onChange: (v: string) => void; minRows?: number; label?: string; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const wide = useMediaQuery('(min-width:1100px)');
  const [tab, setTab] = useState(0);
  const insert = (k: string) => {
    const [a, z] = SNIPPETS[k];
    const el = ref.current;
    if (!el) return onChange(value + a + z);
    const s = el.selectionStart;
    const e = el.selectionEnd;
    const next = value.slice(0, s) + a + value.slice(s, e) + z + value.slice(e);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + a.length, e + a.length);
    });
  };
  const tools: [string, string, React.ReactElement][] = [
    ['bold', 'Bold', <FormatBoldRounded key="b" fontSize="small" />],
    ['italic', 'Italic', <FormatItalicRounded key="i" fontSize="small" />],
    ['heading', 'Heading', <TitleRounded key="h" fontSize="small" />],
    ['list', 'Bullet list', <FormatListBulletedRounded key="l" fontSize="small" />],
    ['task', 'Checklist', <ChecklistRounded key="t" fontSize="small" />],
    ['code', 'Code block', <CodeRounded key="c" fontSize="small" />],
    ['link', 'Link', <LinkRounded key="k" fontSize="small" />],
    ['mermaid', 'Mermaid diagram', <AccountTreeRounded key="m" fontSize="small" />],
  ];
  const editor = (
    <TextField
      inputRef={ref}
      label={label}
      multiline
      minRows={minRows}
      value={value}
      placeholder={placeholder ?? 'Write in Markdown. Use [[Note title]] to link notes, ```mermaid for diagrams.'}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Tab') {
          e.preventDefault();
          const el = e.target as HTMLTextAreaElement;
          const s = el.selectionStart;
          onChange(value.slice(0, s) + '  ' + value.slice(el.selectionEnd));
          requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
        }
      }}
      slotProps={{ input: { sx: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 13.5, alignItems: 'flex-start' } } }}
    />
  );
  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mb: 1, flexWrap: 'wrap' }}>
        {tools.map(([k, t, icon]) => (
          <Tooltip key={k} title={t}>
            <IconButton size="small" aria-label={t} onClick={() => insert(k)}>
              {icon}
            </IconButton>
          </Tooltip>
        ))}
        {!wide && (
          <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ ml: 'auto', minHeight: 32 }}>
            <Tab label="Write" sx={{ minHeight: 32, py: 0 }} />
            <Tab label="Preview" sx={{ minHeight: 32, py: 0 }} />
          </Tabs>
        )}
      </Stack>
      {wide ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
          {editor}
          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, px: 2, py: 1, overflow: 'auto', maxHeight: 640 }}>
            {value.trim() ? <Markdown>{value}</Markdown> : <Box sx={{ color: 'text.secondary', py: 1, fontSize: 14 }}>Preview appears here.</Box>}
          </Box>
        </Box>
      ) : tab === 0 ? (
        editor
      ) : (
        <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, px: 2, py: 1, minHeight: 200 }}>
          {value.trim() ? <Markdown>{value}</Markdown> : <Button disabled>Nothing to preview</Button>}
        </Box>
      )}
    </Box>
  );
}
