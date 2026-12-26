function renderInline(text) {
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((?:https?:\/\/[^\s)]+|\/[^\s)]*)\))/g;
  let lastIndex = 0;
  let match;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(<code key={key++}>{token.slice(1, -1)}</code>);
    } else {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        parts.push(
          <a key={key++} href={linkMatch[2]} target="_blank" rel="noopener noreferrer">
            {linkMatch[1]}
          </a>,
        );
      } else {
        parts.push(token);
      }
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

export function SafeMarkdown({ markdown }) {
  const lines = String(markdown || "").split(/\r?\n/);
  const blocks = [];
  let listItems = [];

  const flushList = (idx) => {
    if (listItems.length > 0) {
      blocks.push(<ul key={`ul-${idx}`}>{listItems}</ul>);
      listItems = [];
    }
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }
    if (line.startsWith("### ")) {
      flushList(idx);
      blocks.push(<h3 key={idx}>{renderInline(line.slice(4))}</h3>);
    } else if (line.startsWith("## ")) {
      flushList(idx);
      blocks.push(<h2 key={idx}>{renderInline(line.slice(3))}</h2>);
    } else if (line.startsWith("# ")) {
      flushList(idx);
      blocks.push(<h1 key={idx}>{renderInline(line.slice(2))}</h1>);
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      listItems.push(<li key={idx}>{renderInline(line.slice(2))}</li>);
    } else {
      flushList(idx);
      blocks.push(<p key={idx}>{renderInline(line)}</p>);
    }
  });
  flushList(lines.length);

  return <div className="md-content">{blocks}</div>;
}
