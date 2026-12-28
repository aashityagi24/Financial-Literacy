import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { FileText, Filter, FolderOpen, Search, XCircle, Eye } from 'lucide-react';
import { API, getAssetUrl } from '@/App';
import { toast } from 'sonner';

const LABELS = ['A', 'B', 'C', 'D'];

const readyLabel = (count) => `${count} ready question${count === 1 ? '' : 's'}`;

const answerText = (q) => {
  const text = (letter) => `${letter}. ${q.options?.[LABELS.indexOf(letter)] || ''}`;
  if (q.question_type === 'mcq') return text(q.correct_answer);
  if (q.question_type === 'multi_select') return q.correct_answer.map(text).join(', ');
  return String(q.correct_answer);
};

const PreviewQuestion = ({ q, number }) => (
  <div className="border-2 border-[#1D3557]/15 rounded-xl p-3">
    <p className="font-medium text-[#1D3557] text-sm">Q{number}. {q.question_text}</p>
    {q.image_url && <img src={getAssetUrl(q.image_url)} alt="" className="max-h-32 rounded mt-2" />}
    {['mcq', 'multi_select'].includes(q.question_type) && (
      <ul className="text-sm text-[#3D5A80] mt-1">
        {q.options.map((o, i) => o && <li key={LABELS[i]}>{LABELS[i]}. {o}</li>)}
      </ul>
    )}
    <p className="text-sm font-bold text-[#06A77D] mt-1">Answer: {answerText(q)}</p>
    <p className="text-xs text-[#3D5A80]/70">{q.points || 5} XP</p>
  </div>
);

const Preview = ({ item, onBack, onSelect }) => (
  <div className="flex-1 overflow-y-auto p-4 space-y-3" data-testid="repo-preview">
    <div className="flex gap-2 justify-between">
      <button type="button" onClick={onBack} className="px-4 py-2 rounded-lg border font-bold text-sm text-[#1D3557]" data-testid="repo-preview-back">← Back</button>
      <button type="button" onClick={() => onSelect(item)} className="px-4 py-2 rounded-lg bg-[#06D6A0] font-bold text-sm text-[#1D3557]" data-testid="repo-preview-select">Select this resource</button>
    </div>
    <h3 className="font-bold text-lg text-[#1D3557]">{item.title}</h3>
    {item.description && <p className="text-sm text-[#3D5A80] whitespace-pre-line">{item.description}</p>}
    {item.file_type === 'image' ? (
      <img src={getAssetUrl(item.file_url)} alt={item.title} className="max-w-full mx-auto rounded-lg border" />
    ) : (
      <>
        <iframe src={getAssetUrl(item.file_url)} title={item.title} className="w-full h-[55vh] rounded-lg border" />
        <a href={getAssetUrl(item.file_url)} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-[#3D5A80] underline">Open PDF in a new tab</a>
      </>
    )}
    <h4 className="font-bold text-[#1D3557]">{item.questions.length ? readyLabel(item.questions.length) : 'No ready questions'}</h4>
    {item.questions.map((q, i) => <PreviewQuestion key={i} q={q} number={i + 1} />)}
  </div>
);

const ItemCard = ({ item, onSelect, onPreview }) => (
  <div className="bg-white rounded-xl border-2 border-gray-200 overflow-hidden hover:border-[#06D6A0] hover:shadow-lg transition-shadow flex flex-col">
    <button type="button" onClick={() => onSelect(item)} className="text-left flex-1" data-testid={`repo-item-${item.item_id}`}>
      <div className="h-32 bg-gray-100 flex items-center justify-center overflow-hidden">
        {item.file_type === 'image'
          ? <img src={getAssetUrl(item.file_url)} alt={item.title} className="w-full h-full object-cover" />
          : <FileText className="w-12 h-12 text-red-500" />}
      </div>
      <div className="p-3">
        <h4 className="font-bold text-[#1D3557] text-sm truncate">{item.title}</h4>
        {item.description && <p className="text-xs text-[#3D5A80] line-clamp-2 mt-0.5">{item.description}</p>}
        <p className="text-xs text-[#3D5A80]/70 truncate mt-1">{item.topic_name} &gt; {item.subtopic_name}</p>
        <p className="text-xs text-[#3D5A80]/60">Grade {item.min_grade}-{item.max_grade}</p>
        {item.questions.length > 0 && (
          <span className="inline-block mt-2 px-2 py-0.5 rounded bg-[#FFD23F]/40 text-[#1D3557] text-xs font-bold" data-testid={`repo-ready-${item.item_id}`}>
            {readyLabel(item.questions.length)}
          </span>
        )}
      </div>
    </button>
    <button type="button" onClick={() => onPreview(item)} className="border-t py-2 text-xs font-bold text-[#3D5A80] hover:bg-[#E0FBFC] flex items-center justify-center gap-1" data-testid={`repo-preview-btn-${item.item_id}`}>
      <Eye className="w-3 h-3" /> Preview
    </button>
  </div>
);

export const RepositoryPicker = ({ fileType, grade, onSelect, onClose }) => {
  const [data, setData] = useState({ items: [], topics: [] });
  const [chapters, setChapters] = useState([]);
  const [chapter, setChapter] = useState('');
  const [lesson, setLesson] = useState('');
  const [search, setSearch] = useState('');
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    let stale = false;
    const params = { file_type: fileType, topic_id: chapter || undefined, subtopic_id: lesson || undefined, grade };
    axios.get(`${API}/teacher/repository`, { params })
      .then((res) => { if (!stale) setData({ items: res.data.items || [], topics: res.data.topics || [] }); })
      .catch(() => toast.error('Failed to load the repository'));
    return () => { stale = true; };
  }, [fileType, grade, chapter, lesson]);

  useEffect(() => {
    setChapters([]);
    if (!chapter) return;
    axios.get(`${API}/teacher/repository/subtopics/${chapter}`)
      .then((res) => setChapters(res.data.subtopics || []))
      .catch(() => toast.error('Failed to load lessons'));
  }, [chapter]);

  const query = search.toLowerCase();
  const items = data.items.filter((item) =>
    !query || [item.title, item.description, ...(item.tags || [])].some((t) => t?.toLowerCase().includes(query)));
  const kind = fileType === 'image' ? 'Image' : 'PDF';

  return createPortal(
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 pointer-events-auto" style={{ zIndex: 9999 }} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[85vh] overflow-hidden flex flex-col shadow-2xl" data-testid="repo-picker">
        <div className="p-4 border-b flex items-center justify-between bg-[#1D3557]">
          <div>
            <h2 className="text-xl font-bold text-white" style={{ fontFamily: 'Fredoka' }}>
              <FolderOpen className="w-5 h-5 inline mr-2" />Select {kind} from Repository
            </h2>
            <p className="text-white/70 text-sm">Click on a resource to select it</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 hover:bg-white/20 rounded-full text-white" data-testid="repo-picker-close">
            <XCircle className="w-6 h-6" />
          </button>
        </div>

        {preview ? <Preview item={preview} onBack={() => setPreview(null)} onSelect={onSelect} /> : (
          <>
            <div className="p-4 border-b bg-gray-50 flex flex-wrap gap-3 items-center">
              <Filter className="w-4 h-4 text-[#3D5A80]" />
              <select value={chapter} onChange={(e) => { setChapter(e.target.value); setLesson(''); }} className="px-3 py-1.5 border rounded-lg text-sm max-w-full" aria-label="Chapter" data-testid="repo-filter-chapter">
                <option value="">All Chapters</option>
                {data.topics.map((t) => <option key={t.topic_id} value={t.topic_id}>{t.title}</option>)}
              </select>
              {chapter && (
                <select value={lesson} onChange={(e) => setLesson(e.target.value)} className="px-3 py-1.5 border rounded-lg text-sm max-w-full" aria-label="Lesson" data-testid="repo-filter-lesson">
                  <option value="">All Lessons</option>
                  {chapters.map((s) => <option key={s.topic_id} value={s.topic_id}>{s.title}</option>)}
                </select>
              )}
              <div className="flex-1 min-w-[200px] relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input placeholder="Search by title or tags..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-4 py-1.5 border rounded-lg text-sm" data-testid="repo-search" />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {items.length === 0 ? (
                <div className="text-center py-12" data-testid="repo-empty">
                  <FolderOpen className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                  <h3 className="text-lg font-bold text-[#1D3557] mb-2">No {kind}s Available</h3>
                  <p className="text-[#3D5A80] text-sm">{search || chapter ? 'Try different filters' : 'Admin needs to upload resources first'}</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {items.map((item) => <ItemCard key={item.item_id} item={item} onSelect={onSelect} onPreview={setPreview} />)}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};
