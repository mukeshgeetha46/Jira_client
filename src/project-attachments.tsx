import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { download, errorMessage, getFile } from './api';
import { queries } from './queries';
import type { AttachmentSearch, ProjectAttachment } from './types';
import { Button, EmptyState, ErrorState, Field, Icon, IssueAnchor, Pagination, Skeleton, timeLabel, useToast } from './ui';
import { useProjectWorkspace } from './workspace';

const initial: AttachmentSearch = { page: 1, limit: 16 };
const pathFor = (file: ProjectAttachment) => `/issues/${file.issueKey}/attachments/${file.id}`;

function FilePreview({ file }: { file: ProjectAttachment }) {
  const [url,setUrl]=useState('');
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!file.mimeType.startsWith('image/'))return;
    const controller=new AbortController(); let objectUrl='';
    const load=()=>{void getFile(pathFor(file),controller.signal).then(blob=>{if(controller.signal.aborted)return;objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);}).catch(()=>{});};
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();load();}},{rootMargin:'120px'});
    if(ref.current)observer.observe(ref.current);
    return ()=>{observer.disconnect();controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[file.id,file.issueKey,file.mimeType]);
  return <div ref={ref} className="attachment-preview">{url?<img src={url} alt={file.fileName}/>:<div><Icon name="file" size={34}/><small>{file.mimeType==='application/pdf'?'PDF document':file.mimeType.startsWith('image/')?'Image':file.mimeType==='text/csv'?'Spreadsheet':'Text document'}</small></div>}</div>;
}

export function AttachmentsPage() {
  const {project}=useProjectWorkspace(); const toast=useToast(); const members=useQuery(queries.members(project.key));
  const [filters,setFilters]=useState<AttachmentSearch>(initial); const [draft,setDraft]=useState<AttachmentSearch>(initial);
  const data=useQuery(queries.attachments(project.key,filters));
  const field=<K extends keyof AttachmentSearch>(key:K,value:AttachmentSearch[K])=>setDraft(previous=>({...previous,[key]:value}));
  return <section><div className="project-section-heading"><div><h2>Attachments</h2><p>Browse and download files attached to the project's issues.</p></div></div>
    <form className="card attachment-filter" onSubmit={event=>{event.preventDefault();setFilters({...draft,page:1});}}><Field label="Search attachments"><input value={draft.q??''} onChange={event=>field('q',event.target.value)} placeholder="File name or issue"/></Field><Field label="Added by"><select value={draft.uploader??''} onChange={event=>field('uploader',event.target.value||undefined)}><option value="">Everyone</option>{members.data?.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}</select></Field><Field label="Attachment type"><select value={draft.kind??''} onChange={event=>field('kind',(event.target.value||undefined) as AttachmentSearch['kind'])}><option value="">All files</option><option value="image">Images</option><option value="pdf">PDF</option><option value="text">Text and CSV</option></select></Field><Field label="Added from"><input type="date" value={draft.from??''} onChange={event=>field('from',event.target.value||undefined)}/></Field><Field label="Added to"><input type="date" value={draft.to??''} min={draft.from} onChange={event=>field('to',event.target.value||undefined)}/></Field><div className="attachment-filter-actions"><Button className="secondary compact" onClick={()=>{setDraft(initial);setFilters(initial);}}>Clear</Button><Button className="primary compact" type="submit" icon="filter">Apply</Button></div></form>
    {data.isPending?<Skeleton rows={6}/>:data.isError?<ErrorState error={data.error} retry={()=>void data.refetch()}/>:data.data.data.length?<><div className="attachment-gallery">{data.data.data.map(file=><article className="card attachment-tile" key={file.id}><FilePreview file={file}/><div className="attachment-tile-body"><h3 title={file.fileName}>{file.fileName}</h3><IssueAnchor issueKey={file.issueKey} className="text-link">{file.issueKey} · {file.issueTitle}</IssueAnchor><small>{file.uploaderName||'Former member'} · {timeLabel(file.createdAt)} · {Math.max(1,Math.round(Number(file.size)/1024))} KB</small><Button className="secondary compact" icon="download" onClick={()=>void download(pathFor(file),file.fileName).catch(error=>toast(errorMessage(error),'error'))}>Download</Button></div></article>)}</div><Pagination {...data.data.pagination} setPage={page=>setFilters(previous=>({...previous,page}))}/></>:<div className="card"><EmptyState icon="file" title="No matching attachments" text="Files uploaded in issue details will appear here."/></div>}
  </section>;
}
