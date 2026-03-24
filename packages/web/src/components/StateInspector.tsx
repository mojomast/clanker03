import { useState, useMemo } from 'react';

interface StateInspectorProps {
  state: Record<string, unknown>;
}

export function StateInspector({ state }: StateInspectorProps) {
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set(['']));
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const tabs = useMemo(() => Object.keys(state), [state]);

  useMemo(() => {
    if (!activeTab && tabs.length > 0) {
      setActiveTab(tabs[0]);
    }
  }, [tabs, activeTab]);

  const activeData = useMemo(() => {
    if (!activeTab || !state[activeTab]) return null;
    return state[activeTab];
  }, [state, activeTab]);

  function togglePath(path: string) {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }

  function copyToClipboard() {
    if (activeData) {
      navigator.clipboard.writeText(JSON.stringify(activeData, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  function expandAll() {
    const allPaths = collectPaths(activeData, '');
    setExpandedPaths(new Set(allPaths));
  }

  function collapseAll() {
    setExpandedPaths(new Set(['']));
  }

  function collectPaths(obj: unknown, prefix: string): string[] {
    if (obj === null || typeof obj !== 'object') return [];
    const paths: string[] = [prefix || 'root'];
    if (Array.isArray(obj)) {
      obj.forEach((item, index) => {
        paths.push(...collectPaths(item, `${prefix}[${index}]`));
      });
    } else {
      Object.entries(obj as Record<string, unknown>).forEach(([key, value]) => {
        const path = prefix ? `${prefix}.${key}` : key;
        paths.push(path);
        paths.push(...collectPaths(value, path));
      });
    }
    return paths;
  }

  function highlightText(text: string, query: string): React.ReactNode {
    if (!query) return text;
    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();
    const index = lowerText.indexOf(lowerQuery);
    if (index === -1) return text;
    return (
      <>
        {text.slice(0, index)}
        <span style={styles.highlight}>{text.slice(index, index + query.length)}</span>
        {text.slice(index + query.length)}
      </>
    );
  }

  function renderValue(value: unknown, path: string, depth: number = 0): React.ReactNode {
    const isExpanded = expandedPaths.has(path);
    const indent = depth * 16;

    if (value === null) {
      return <span style={styles.null}>null</span>;
    }

    if (value === undefined) {
      return <span style={styles.null}>undefined</span>;
    }

    if (typeof value === 'boolean') {
      return <span style={styles.boolean}>{value.toString()}</span>;
    }

    if (typeof value === 'number') {
      return <span style={styles.number}>{value}</span>;
    }

    if (typeof value === 'string') {
      if (searchQuery && !value.toLowerCase().includes(searchQuery.toLowerCase())) {
        return <span style={styles.string}>"{value}"</span>;
      }
      return <span style={styles.string}>"{highlightText(value, searchQuery)}"</span>;
    }

    if (Array.isArray(value)) {
      if (value.length === 0) {
        return <span style={styles.bracket}>[]</span>;
      }
      return (
        <div>
          <span
            style={styles.toggle}
            onClick={() => togglePath(path)}
          >
            {isExpanded ? '\u25BC' : '\u25B6'} [
          </span>
          {isExpanded && (
            <div>
              {value.map((item, index) => (
                <div key={index} style={{ ...styles.line, paddingLeft: indent + 16 }}>
                  <span style={styles.key}>{index}:</span>{' '}
                  {renderValue(item, `${path}[${index}]`, depth + 1)}
                  {index < value.length - 1 && <span>,</span>}
                </div>
              ))}
              <div style={{ ...styles.line, paddingLeft: indent + 16 }}>
                <span style={styles.bracket}>]</span>
              </div>
            </div>
          )}
          {!isExpanded && <span style={styles.bracket}>...]</span>}
        </div>
      );
    }

    if (typeof value === 'object') {
      const entries = Object.entries(value as Record<string, unknown>);
      if (entries.length === 0) {
        return <span style={styles.bracket}>{'{}'}</span>;
      }
      return (
        <div>
          <span
            style={styles.toggle}
            onClick={() => togglePath(path)}
          >
            {isExpanded ? '\u25BC' : '\u25B6'} {'{'}
          </span>
          {isExpanded && (
            <div>
              {entries.map(([key, val], index) => (
                <div key={key} style={{ ...styles.line, paddingLeft: indent + 16 }}>
                  <span style={styles.key}>"{highlightText(key, searchQuery)}":</span>{' '}
                  {renderValue(val, path ? `${path}.${key}` : key, depth + 1)}
                  {index < entries.length - 1 && <span>,</span>}
                </div>
              ))}
              <div style={{ ...styles.line, paddingLeft: indent + 16 }}>
                <span style={styles.bracket}>{'}'}</span>
              </div>
            </div>
          )}
          {!isExpanded && <span style={styles.bracket}>...{'}'}</span>}
        </div>
      );
    }

    return String(value);
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div style={styles.tabs}>
          {tabs.map((tab) => (
            <button
              key={tab}
              style={{
                ...styles.tab,
                borderBottom: activeTab === tab ? '2px solid #3b82f6' : '2px solid transparent',
                color: activeTab === tab ? '#3b82f6' : '#6b7280',
              }}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
        </div>
        <div style={styles.toolbar}>
          <input
            type="text"
            placeholder="Search..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={styles.search}
          />
          <button style={styles.toolButton} onClick={expandAll}>
            Expand
          </button>
          <button style={styles.toolButton} onClick={collapseAll}>
            Collapse
          </button>
          <button style={styles.toolButton} onClick={copyToClipboard}>
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      </div>

      <div style={styles.content}>
        {activeData ? (
          <pre style={styles.pre}>
            {renderValue(activeData, '')}
          </pre>
        ) : (
          <div style={styles.empty}>No data</div>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    backgroundColor: 'white',
    borderRadius: '0.5rem',
    border: '1px solid #e5e7eb',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '0.5rem 1rem',
    borderBottom: '1px solid #e5e7eb',
    backgroundColor: '#f9fafb',
    flexWrap: 'wrap',
    gap: '0.5rem',
  },
  tabs: {
    display: 'flex',
    gap: '0.5rem',
  },
  tab: {
    padding: '0.5rem 0.75rem',
    fontSize: '0.875rem',
    fontWeight: 500,
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    transition: 'color 0.15s, border-color 0.15s',
  },
  toolbar: {
    display: 'flex',
    gap: '0.5rem',
    alignItems: 'center',
  },
  search: {
    padding: '0.375rem 0.5rem',
    border: '1px solid #e5e7eb',
    borderRadius: '0.375rem',
    fontSize: '0.75rem',
    width: '120px',
  },
  toolButton: {
    padding: '0.375rem 0.5rem',
    fontSize: '0.75rem',
    backgroundColor: '#f3f4f6',
    border: '1px solid #e5e7eb',
    borderRadius: '0.375rem',
    cursor: 'pointer',
  },
  content: {
    padding: '1rem',
    maxHeight: '300px',
    overflowY: 'auto',
  },
  pre: {
    margin: 0,
    fontSize: '0.75rem',
    lineHeight: 1.5,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  },
  line: {
    lineHeight: 1.6,
  },
  toggle: {
    cursor: 'pointer',
    color: '#6b7280',
    userSelect: 'none',
  },
  key: {
    color: '#059669',
  },
  string: {
    color: '#d97706',
  },
  number: {
    color: '#0284c7',
  },
  boolean: {
    color: '#7c3aed',
  },
  null: {
    color: '#6b7280',
    fontStyle: 'italic',
  },
  bracket: {
    color: '#6b7280',
  },
  highlight: {
    backgroundColor: '#fef08a',
    padding: '0 2px',
    borderRadius: '2px',
  },
  empty: {
    textAlign: 'center',
    color: '#6b7280',
    padding: '1rem',
  },
};
