import { useEffect, useRef, useState } from 'react';
import { Button, Icon } from './ui';

const allowed = new Set(['P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'UL', 'OL', 'LI', 'CODE', 'PRE', 'BLOCKQUOTE', 'A']);
const blocked = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE']);

function sanitize(value: string) {
  const source = new DOMParser().parseFromString(value, 'text/html');
  const container = document.createElement('div');
  const append = (node: Node, parent: HTMLElement) => {
    if (node.nodeType === Node.TEXT_NODE) { parent.append(document.createTextNode(node.textContent || '')); return; }
    if (!(node instanceof Element) || blocked.has(node.tagName)) return;
    if (!allowed.has(node.tagName)) { Array.from(node.childNodes).forEach((child) => append(child, parent)); return; }
    const target = document.createElement(node.tagName.toLowerCase());
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      if (/^(?:https?:\/\/|mailto:)/i.test(href)) { target.setAttribute('href', href); target.setAttribute('rel', 'noopener noreferrer'); target.setAttribute('target', '_blank'); }
    }
    Array.from(node.childNodes).forEach((child) => append(child, target));
    parent.append(target);
  };
  Array.from(source.body.childNodes).forEach((child) => append(child, container));
  return container.innerHTML;
}

function descriptionMarkup(value: string) {
  if (/^\s*<(?:p|div|br|b|strong|i|em|u|s|ul|ol|li|code|pre|blockquote|a)(?:\s|>|\/)/i.test(value)) return sanitize(value);
  const container = document.createElement('div');
  container.textContent = value;
  return container.innerHTML.replace(/\r?\n/g, '<br>');
}

export function RichDescription({ value, editable, onSave }: { value: string; editable: boolean; onSave: (value: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const editor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (editing && editor.current) { editor.current.innerHTML = descriptionMarkup(value); editor.current.focus(); }
  }, [editing, value]);

  async function save() {
    if (!editor.current) return;
    const content = editor.current.textContent?.trim() ? sanitize(editor.current.innerHTML) : '';
    setSaving(true);
    if (await onSave(content)) setEditing(false);
    setSaving(false);
  }

  if (!editing) return <div className="description-preview"><div className="section-heading"><h3>Description</h3>{editable && <Button className="quiet compact" icon="edit" onClick={() => setEditing(true)}>Edit</Button>}</div>{value ? <div className="rich-content" dangerouslySetInnerHTML={{ __html: descriptionMarkup(value) }}/> : <p className="muted">No description yet.</p>}</div>;
  const commands = [{ command: 'bold', label: 'Bold', text: 'B' }, { command: 'italic', label: 'Italic', text: 'I' }, { command: 'underline', label: 'Underline', text: 'U' }, { command: 'insertUnorderedList', label: 'Bullet list', text: '• List' }, { command: 'insertOrderedList', label: 'Numbered list', text: '1. List' }];

  return <div><div className="section-heading"><h3>Description</h3></div><div className="rich-editor"><div className="format-bar" aria-label="Text formatting">{commands.map((item) => <button key={item.command} type="button" className={`format-button ${item.command}`} title={item.label} aria-label={item.label} onMouseDown={(event) => event.preventDefault()} onClick={() => { editor.current?.focus(); document.execCommand(item.command); }}>{item.text}</button>)}</div>
    <div ref={editor} contentEditable={!saving} role="textbox" aria-label="Description editor" aria-multiline="true" className="rich-content rich-input" data-placeholder="Add a description…" onPaste={(event) => { event.preventDefault(); document.execCommand('insertText', false, event.clipboardData.getData('text/plain')); }}/></div><div className="section-actions"><Button className="secondary compact" disabled={saving} onClick={() => setEditing(false)}>Cancel</Button><Button className="primary compact" disabled={saving} onClick={() => void save()}><Icon name="check" size={15}/> Save description</Button></div></div>;
}
