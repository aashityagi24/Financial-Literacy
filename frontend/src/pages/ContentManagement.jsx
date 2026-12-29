import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { API, getAssetUrl } from '@/App';
import { uploadFile } from '@/utils/chunkedUpload';
import { toast } from 'sonner';
import { 
  Shield, ChevronLeft, ChevronRight, ChevronDown, ChevronUp,
  Plus, Trash2, Edit2, Save, X, FolderOpen, FileText, BookOpen,
  FileSpreadsheet, Gamepad2, Upload, Image, Eye, EyeOff, Download,
  Video, Book, Layers, ListOrdered, Library, Settings, Info, GripVertical, MoveRight, Database, Search, Lightbulb, Copy,
  Users, MessagesSquare
} from 'lucide-react';
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

const CONTENT_TYPES = [
  { value: 'worksheet', label: 'Worksheet', icon: FileSpreadsheet, color: 'bg-orange-100 text-orange-600', description: 'Practice sheets' },
  { value: 'activity', label: 'Activity', icon: Gamepad2, color: 'bg-purple-100 text-purple-600', description: 'Interactive content' },
  { value: 'book', label: 'Book', icon: BookOpen, color: 'bg-green-100 text-green-600', description: 'Reading materials' },
  { value: 'workbook', label: 'Workbook', icon: Book, color: 'bg-blue-100 text-blue-600', description: 'Exercise books' },
  { value: 'know_it_sheet', label: 'Know-It Sheet', icon: Lightbulb, color: 'bg-yellow-100 text-yellow-700', description: 'Knowledge sheets' },
  { value: 'video', label: 'Video', icon: Video, color: 'bg-red-100 text-red-600', description: 'Educational videos' },
  { value: 'group_project', label: 'Group Project', icon: Users, color: 'bg-teal-100 text-teal-600', description: 'Collaborative team work' },
  { value: 'discussion', label: 'Discussion', icon: MessagesSquare, color: 'bg-pink-100 text-pink-600', description: 'Talk it out — in class or at home' },
];

// Default visibility per teacher/parent-oriented type (not shown to kids by
// default). Discussion can be a class talk (teacher) or an at-home talk (parent).
const DEFAULT_VISIBILITY = {
  group_project: ['teacher'],
  discussion: ['teacher', 'parent'],
};
const defaultVisibilityFor = (type) => DEFAULT_VISIBILITY[type] || ['child'];

// Distinct colour treatment per role so Child / Parent / Teacher are instantly
// tellable apart wherever "visible to" is shown or selected.
const ROLE_STYLES = {
  child: { label: 'Child', badge: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500', checkbox: 'text-emerald-600 focus:ring-emerald-500', chip: 'border-emerald-400 bg-emerald-50 text-emerald-700' },
  parent: { label: 'Parent', badge: 'bg-blue-100 text-blue-700', dot: 'bg-blue-500', checkbox: 'text-blue-600 focus:ring-blue-500', chip: 'border-blue-400 bg-blue-50 text-blue-700' },
  teacher: { label: 'Teacher', badge: 'bg-purple-100 text-purple-700', dot: 'bg-purple-500', checkbox: 'text-purple-600 focus:ring-purple-500', chip: 'border-purple-400 bg-purple-50 text-purple-700' },
};

// Curriculums content can belong to. Content items drive delivery scoping to a
// school's enabled curricula; topics/subtopics carry the tag for organisation.
const CURRICULA = [
  { id: 'financial_literacy', name: 'Financial Literacy' },
  { id: 'money_entrepreneurship', name: 'Money Masters & Entrepreneurship' },
];

const CurriculaSelector = ({ value = [], onChange }) => (
  <div className="space-y-2" data-testid="curricula-selector">
    <label className="block text-sm font-medium text-gray-700">Curriculum</label>
    <p className="text-xs text-gray-500">Which curriculum(s) this belongs to. Schools only see curricula they've enabled.</p>
    <div className="flex flex-wrap gap-3">
      {CURRICULA.map(c => (
        <label key={c.id} className="flex items-center gap-2 cursor-pointer" data-testid={`curricula-opt-${c.id}`}>
          <input
            type="checkbox"
            checked={(value || []).includes(c.id)}
            onChange={(e) => {
              const next = e.target.checked
                ? [...(value || []), c.id]
                : (value || []).filter(x => x !== c.id);
              if (!next.length) {
                toast.error('At least one curriculum is required');
              }
              onChange(next.length ? next : ['financial_literacy']);
            }}
            className="w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500"
          />
          <span className="text-sm text-gray-700">{c.name}</span>
        </label>
      ))}
    </div>
  </div>
);

// Per-curriculum "placement" fields, shown once an item belongs to more than
// one curriculum. curricula[0] is the item's home (uses its own parent_id /
// topic_id + min_grade / max_grade as-is). Every OTHER ticked curriculum gets
// its own topic/subtopic + grade range, stored under
// curriculum_overrides.<curriculum_id> = { parent_id, min_grade, max_grade }.
const CurriculumOverridesPanel = ({ curricula = [], overrides = {}, onChange, ownMinGrade, ownMaxGrade, pickerLevel = 'none', topics = [] }) => {
  const secondary = curricula.slice(1);
  if (secondary.length === 0) return null;

  const setOverride = (cid, patch) => {
    onChange({ ...overrides, [cid]: { ...overrides[cid], ...patch } });
  };

  return (
    <div className="space-y-3">
      {secondary.map(cid => {
        const curName = CURRICULA.find(c => c.id === cid)?.name || cid;
        const ov = overrides[cid] || {};
        // Only topics already tagged with this curriculum are valid targets —
        // otherwise the placed subtopic/content would silently vanish when
        // browsing that curriculum (its parent wouldn't show up there).
        const curriculumTopics = topics.filter(t => (t.curricula || ['financial_literacy']).includes(cid));
        const ownerTopic = pickerLevel === 'subtopic'
          ? topics.find(t => (t.subtopics || []).some(s => s.topic_id === ov.parent_id))
          : null;
        const topicPickerValue = pickerLevel === 'topic' ? (ov.parent_id || '') : (ownerTopic?.topic_id || ov._topic_hint || '');
        return (
          <div key={cid} className="border border-blue-200 bg-blue-50/60 rounded-lg p-3 space-y-3" data-testid={`curriculum-override-${cid}`}>
            <p className="text-sm font-medium text-blue-900">Placement for {curName}</p>
            <p className="text-xs text-blue-700">This also lives under {curName} — choose where it sits there and which grades it applies to.</p>
            {pickerLevel !== 'none' && (
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Chapter ({curName})</label>
                {curriculumTopics.length === 0 ? (
                  <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">
                    No chapters are tagged with {curName} yet. Tag a Chapter with this curriculum first.
                  </p>
                ) : (
                  <Select
                    value={topicPickerValue}
                    onValueChange={(v) => {
                      if (pickerLevel === 'topic') setOverride(cid, { parent_id: v });
                      else setOverride(cid, { _topic_hint: v, parent_id: '' });
                    }}
                  >
                    <SelectTrigger data-testid={`curriculum-override-topic-${cid}`}><SelectValue placeholder="Select a topic" /></SelectTrigger>
                    <SelectContent>
                      {curriculumTopics.map(t => <SelectItem key={t.topic_id} value={t.topic_id}>{t.title}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </div>
            )}
            {pickerLevel === 'subtopic' && (
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Lesson ({curName})</label>
                {topicPickerValue && (topics.find(t => t.topic_id === topicPickerValue)?.subtopics || []).filter(s => (s.curricula || ['financial_literacy']).includes(cid)).length === 0 ? (
                  <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">
                    No subtopics under this topic are tagged with {curName} yet. Tag a subtopic with this curriculum first.
                  </p>
                ) : (
                  <Select
                    value={ov.parent_id || ''}
                    onValueChange={(v) => setOverride(cid, { parent_id: v })}
                    disabled={!topicPickerValue}
                  >
                    <SelectTrigger data-testid={`curriculum-override-subtopic-${cid}`}><SelectValue placeholder={topicPickerValue ? 'Select a subtopic' : 'Pick a topic first'} /></SelectTrigger>
                    <SelectContent>
                      {(topics.find(t => t.topic_id === topicPickerValue)?.subtopics || []).filter(s => (s.curricula || ['financial_literacy']).includes(cid)).map(s => (
                        <SelectItem key={s.topic_id} value={s.topic_id}>{s.title}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Min Grade ({curName})</label>
                <Select value={String(ov.min_grade ?? ownMinGrade)} onValueChange={(v) => setOverride(cid, { min_grade: parseInt(v) })}>
                  <SelectTrigger data-testid={`curriculum-override-min-grade-${cid}`}><SelectValue /></SelectTrigger>
                  <SelectContent>{GRADE_OPTIONS.map(g => <SelectItem key={g.value} value={String(g.value)}>{g.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Max Grade ({curName})</label>
                <Select value={String(ov.max_grade ?? ownMaxGrade)} onValueChange={(v) => setOverride(cid, { max_grade: parseInt(v) })}>
                  <SelectTrigger data-testid={`curriculum-override-max-grade-${cid}`}><SelectValue /></SelectTrigger>
                  <SelectContent>{GRADE_OPTIONS.map(g => <SelectItem key={g.value} value={String(g.value)}>{g.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

const GRADE_OPTIONS = [
  { value: 0, label: 'Kindergarten' },
  { value: 1, label: '1st Grade' },
  { value: 2, label: '2nd Grade' },
  { value: 3, label: '3rd Grade' },
  { value: 4, label: '4th Grade' },
  { value: 5, label: '5th Grade' },
  { value: 6, label: '6th Grade' },
  { value: 7, label: '7th Grade' },
  { value: 8, label: '8th Grade' },
  { value: 9, label: '9th Grade' },
  { value: 10, label: '10th Grade' },
  { value: 11, label: '11th Grade' },
  { value: 12, label: '12th Grade' },
];

// Thumbnail dimensions recommendation
const THUMBNAIL_DIMENSIONS = {
  topic: { width: 400, height: 300, label: '400×300 pixels (4:3 ratio)' },
  subtopic: { width: 320, height: 240, label: '320×240 pixels (4:3 ratio)' },
  content: { width: 320, height: 180, label: '320×180 pixels (16:9 ratio)' },
};

// Thumbnail upload component with dimension info
const ThumbnailUpload = ({ value, onChange, dimensions, inputRef }) => (
  <div>
    <label className="block text-sm font-medium text-gray-700 mb-1">Thumbnail</label>
    <div className="flex items-start gap-3">
      {value ? (
        <img src={getAssetUrl(value)} alt="" className="w-20 h-16 rounded-lg object-cover border border-gray-200" />
      ) : (
        <div className="w-20 h-16 rounded-lg bg-gray-100 border border-dashed border-gray-300 flex items-center justify-center">
          <Image className="w-6 h-6 text-gray-400" />
        </div>
      )}
      <div className="flex-1">
        <input type="file" ref={inputRef} className="hidden" accept="image/*" onChange={onChange} />
        <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()} className="mb-2">
          <Upload className="w-4 h-4 mr-2" /> Upload Image
        </Button>
        <p className="text-xs text-gray-500 flex items-center gap-1">
          <Info className="w-3 h-3" />
          Recommended: {dimensions.label}
        </p>
      </div>
    </div>
  </div>
);

// Sortable Topic Item Component
function SortableTopicItem({ topic, isSelected, onSelect, onEdit, onDelete }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: topic.topic_id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 1000 : 1,
  };
  
  const gradeLabel = topic.min_grade === 0 ? 'K' : topic.min_grade;
  const maxGradeLabel = topic.max_grade;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`border rounded-xl p-4 cursor-pointer transition-all hover:shadow-md bg-white ${
        isSelected ? 'border-blue-500 bg-blue-50' : 'hover:border-gray-300'
      } ${isDragging ? 'shadow-lg' : ''}`}
      onClick={onSelect}
      data-testid={`topic-row-${topic.topic_id}`}
    >
      <div className="flex items-center gap-4">
        {/* Drag Handle */}
        <div
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing p-1 hover:bg-gray-100 rounded"
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="w-5 h-5 text-gray-400" />
        </div>
        
        {/* Thumbnail */}
        {topic.thumbnail ? (
          <img src={getAssetUrl(topic.thumbnail)} alt="" className="w-16 h-12 rounded-lg object-contain bg-white border border-gray-200" />
        ) : (
          <div className="w-16 h-12 rounded-lg bg-blue-100 flex items-center justify-center">
            <FolderOpen className="w-6 h-6 text-blue-500" />
          </div>
        )}
        
        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="font-medium text-gray-800 truncate">{topic.title}</h3>
            <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 font-medium">
              Grade {gradeLabel}-{maxGradeLabel}
            </span>
          </div>
          <p className="text-sm text-gray-500 line-clamp-1">{topic.description}</p>
          <p className="text-xs text-gray-400 mt-1">
            {topic.subtopics?.length || 0} subtopics
          </p>
        </div>
        
        {/* Actions */}
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); onEdit(); }} data-testid={`edit-topic-${topic.topic_id}`}>
            <Edit2 className="w-3 h-3 mr-1" /> Edit
          </Button>
          <Button size="sm" variant="ghost" className="text-red-500 hover:text-red-600" onClick={(e) => { e.stopPropagation(); onDelete(); }} data-testid={`delete-topic-${topic.topic_id}`}>
            <Trash2 className="w-3 h-3 mr-1" /> Delete
          </Button>
        </div>
      </div>
    </div>
  );
}

// Sortable Subtopic Item Component
function SortableSubtopicItem({ subtopic, isSelected, onSelect, onEdit, onDelete, onMove, contentCount }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: subtopic.topic_id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 1000 : 1,
  };
  
  const gradeLabel = subtopic.min_grade === 0 ? 'K' : subtopic.min_grade;
  const maxGradeLabel = subtopic.max_grade;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`border rounded-xl p-4 cursor-pointer transition-all hover:shadow-md bg-white ${
        isSelected ? 'border-green-500 bg-green-50' : 'hover:border-gray-300'
      } ${isDragging ? 'shadow-lg' : ''}`}
      onClick={onSelect}
      data-testid={`subtopic-row-${subtopic.topic_id}`}
    >
      <div className="flex items-center gap-4">
        {/* Drag Handle */}
        <div
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing p-1 hover:bg-gray-100 rounded"
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical className="w-5 h-5 text-gray-400" />
        </div>
        
        {/* Thumbnail */}
        {subtopic.thumbnail ? (
          <img src={getAssetUrl(subtopic.thumbnail)} alt="" className="w-12 h-9 rounded-lg object-contain bg-white border border-gray-200" />
        ) : (
          <div className="w-12 h-9 rounded-lg bg-green-100 flex items-center justify-center">
            <Layers className="w-5 h-5 text-green-500" />
          </div>
        )}
        
        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="font-medium text-gray-800 truncate">{subtopic.title}</h3>
            <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 font-medium">
              Grade {gradeLabel}-{maxGradeLabel}
            </span>
          </div>
          <p className="text-sm text-gray-500 line-clamp-1">{subtopic.description}</p>
          <p className="text-xs text-gray-400 mt-1">{contentCount} content items</p>
        </div>
        
        {/* Actions */}
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" className="text-blue-500 hover:text-blue-600" onClick={(e) => { e.stopPropagation(); onMove(); }} data-testid={`move-subtopic-${subtopic.topic_id}`}>
            <MoveRight className="w-3 h-3 mr-1" /> Move
          </Button>
          <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); onEdit(); }} data-testid={`edit-subtopic-${subtopic.topic_id}`}>
            <Edit2 className="w-3 h-3 mr-1" /> Edit
          </Button>
          <Button size="sm" variant="ghost" className="text-red-500 hover:text-red-600" onClick={(e) => { e.stopPropagation(); onDelete(); }} data-testid={`delete-subtopic-${subtopic.topic_id}`}>
            <Trash2 className="w-3 h-3 mr-1" /> Delete
          </Button>
        </div>
      </div>
    </div>
  );
}

// Sortable Content Item Component for Chapter Plan
function SortableContentItem({ content, onEdit, onDelete, onMove, onDuplicate, onTogglePublish, onToggleMandatory, typeConfig, isSelected, onToggleSelect }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: content.content_id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 1000 : 1,
  };

  const Icon = typeConfig.icon;
  const gradeLabel = content.min_grade === 0 ? 'K' : content.min_grade;
  const maxGradeLabel = content.max_grade;

  // Get preview URL based on content type
  const getPreviewUrl = () => {
    const data = content.content_data || {};
    if (data.html_url) return getAssetUrl(data.html_url);
    if (data.pdf_url) return getAssetUrl(data.pdf_url);
    if (data.video_url) return getAssetUrl(data.video_url);
    if (data.content_url) return data.content_url;
    return null;
  };

  const previewUrl = getPreviewUrl();

  return (
    <div 
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 p-4 border rounded-xl bg-gray-50 ${isDragging ? 'shadow-lg bg-white' : ''} ${isSelected ? 'ring-2 ring-blue-400 bg-blue-50' : ''}`}
      data-testid={`content-row-${content.content_id}`}
    >
      {/* Bulk-select checkbox */}
      <input
        type="checkbox"
        checked={isSelected}
        onChange={onToggleSelect}
        onClick={(e) => e.stopPropagation()}
        className="w-4 h-4 rounded border-gray-300 text-blue-600 cursor-pointer flex-shrink-0"
        data-testid={`content-select-${content.content_id}`}
      />
      {/* Drag Handle */}
      <div
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing p-1 hover:bg-gray-200 rounded"
      >
        <GripVertical className="w-5 h-5 text-gray-400" />
      </div>
      
      {content.thumbnail ? (
        <img src={getAssetUrl(content.thumbnail)} alt="" className="w-14 h-10 rounded-lg object-contain bg-white border border-gray-200" />
      ) : (
        <div className={`w-14 h-10 rounded-lg flex items-center justify-center ${typeConfig.color}`}>
          <Icon className="w-5 h-5" />
        </div>
      )}
      
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h4 className="font-medium text-gray-800">{content.title}</h4>
          <span className={`text-xs px-2 py-0.5 rounded ${typeConfig.color}`}>{typeConfig.label}</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 font-medium">
            Grade {gradeLabel}-{maxGradeLabel}
          </span>
          {content.is_published ? (
            <button onClick={onTogglePublish} className="text-xs px-2 py-0.5 rounded bg-green-100 text-green-600 flex items-center gap-1 hover:bg-green-200 transition-colors cursor-pointer" title="Click to set as Draft">
              <Eye className="w-3 h-3" /> Live
            </button>
          ) : (
            <button onClick={onTogglePublish} className="text-xs px-2 py-0.5 rounded bg-gray-200 text-gray-600 flex items-center gap-1 hover:bg-gray-300 transition-colors cursor-pointer" title="Click to set as Live">
              <EyeOff className="w-3 h-3" /> Draft
            </button>
          )}
          {content.is_mandatory === false ? (
            <button
              onClick={onToggleMandatory}
              className="text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-700 font-medium hover:bg-amber-200 transition-colors cursor-pointer"
              title="Click to set as Mandatory"
              data-testid={`optional-badge-${content.content_id}`}
            >
              Optional
            </button>
          ) : (
            <button
              onClick={onToggleMandatory}
              className="text-xs px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 font-medium hover:bg-indigo-200 transition-colors cursor-pointer"
              title="Click to set as Optional"
              data-testid={`mandatory-badge-${content.content_id}`}
            >
              Mandatory
            </button>
          )}
          {content.visible_to && content.visible_to.length > 0 && content.visible_to.map((role) => (
            <span
              key={role}
              className={`text-xs px-2 py-0.5 rounded font-medium ${ROLE_STYLES[role]?.badge || 'bg-gray-100 text-gray-600'}`}
              data-testid={`visible-to-badge-${role}-${content.content_id}`}
            >
              {ROLE_STYLES[role]?.label || role}
            </span>
          ))}
        </div>
        <p className="text-sm text-gray-500 truncate">{content.description}</p>
        {content.visible_to?.includes('child') && (
          <p className="text-xs text-green-600 font-medium">{content.reward_coins} XP reward</p>
        )}
      </div>
      
      <div className="flex items-center gap-1">
        {previewUrl && (
          <Button 
            size="icon" 
            variant="ghost" 
            className="text-green-500 hover:text-green-600 h-8 w-8"
            onClick={() => window.open(previewUrl, '_blank')}
            title="View"
          >
            <Eye className="w-4 h-4" />
          </Button>
        )}
        <Button size="icon" variant="ghost" className="text-blue-500 hover:text-blue-600 h-8 w-8" onClick={onMove} title="Move" data-testid={`move-content-${content.content_id}`}>
          <MoveRight className="w-4 h-4" />
        </Button>
        <Button size="icon" variant="ghost" className="text-purple-500 hover:text-purple-600 h-8 w-8" onClick={onDuplicate} title="Duplicate" data-testid={`duplicate-content-${content.content_id}`}>
          <Copy className="w-4 h-4" />
        </Button>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onEdit} title="Edit" data-testid={`edit-content-${content.content_id}`}>
          <Edit2 className="w-4 h-4" />
        </Button>
        <Button size="icon" variant="ghost" className="text-red-500 hover:text-red-600 h-8 w-8" onClick={onDelete} title="Delete" data-testid={`delete-content-${content.content_id}`}>
          <Trash2 className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}

export default function ContentManagement({ user }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('topics');
  const [topics, setTopics] = useState([]);
  const [allContent, setAllContent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [gradeFilter, setGradeFilter] = useState('all'); // Grade filter: 'all' or 0-5
  const [curriculumFilter, setCurriculumFilter] = useState('all'); // Curriculum filter: 'all' or a curriculum id
  const [publishFilter, setPublishFilter] = useState('all'); // 'all' | 'live' | 'draft'
  
  // Repository view states
  const [repoSearchQuery, setRepoSearchQuery] = useState('');
  const [repoTypeFilter, setRepoTypeFilter] = useState('all'); // 'all', 'subtopic', 'content'
  const [repoTopicFilter, setRepoTopicFilter] = useState('all');
  const [repoContentTypeFilter, setRepoContentTypeFilter] = useState('all'); // 'all' | worksheet | activity | book | workbook | video
  
  // Selection states - synced with URL params
  const [selectedTopic, _setSelectedTopic] = useState(null);
  const [selectedSubtopic, _setSelectedSubtopic] = useState(null);
  
  const setSelectedTopic = (topicOrUpdater) => {
    const topic = typeof topicOrUpdater === 'function' ? topicOrUpdater(selectedTopic) : topicOrUpdater;
    _setSelectedTopic(topic);
    const params = new URLSearchParams(searchParams);
    if (topic) {
      params.set('topic', topic.topic_id);
    } else {
      params.delete('topic');
      params.delete('subtopic');
    }
    setSearchParams(params, { replace: true });
  };
  
  const setSelectedSubtopic = (subtopic) => {
    _setSelectedSubtopic(subtopic);
    const params = new URLSearchParams(searchParams);
    if (subtopic) {
      params.set('subtopic', subtopic.topic_id);
    } else {
      params.delete('subtopic');
    }
    setSearchParams(params, { replace: true });
  };
  
  // Dialog states
  const [showTopicDialog, setShowTopicDialog] = useState(false);
  const [showSubtopicDialog, setShowSubtopicDialog] = useState(false);
  const [showContentDialog, setShowContentDialog] = useState(false);
  const [showMoveSubtopicDialog, setShowMoveSubtopicDialog] = useState(false);
  const [showMoveContentDialog, setShowMoveContentDialog] = useState(false);
  const [showBulkMoveDialog, setShowBulkMoveDialog] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [itemToMove, setItemToMove] = useState(null);
  const [moveTargetId, setMoveTargetId] = useState('');
  const [bulkMoveTargetId, setBulkMoveTargetId] = useState('');
  const [selectedContentIds, setSelectedContentIds] = useState(new Set());
  
  // Form states
  const [topicForm, setTopicForm] = useState({ title: '', description: '', thumbnail: '', min_grade: 0, max_grade: 5, curricula: ['financial_literacy'], curriculum_overrides: {} });
  const [subtopicForm, setSubtopicForm] = useState({ title: '', description: '', thumbnail: '', min_grade: 0, max_grade: 5, curricula: ['financial_literacy'], curriculum_overrides: {} });
  const [contentForm, setContentForm] = useState({
    title: '', description: '', content_type: 'worksheet', thumbnail: '',
    min_grade: 0, max_grade: 5, reward_coins: 5, is_published: false, is_mandatory: true, content_data: {},
    visible_to: ['child'], // Default visibility to child
    curricula: ['financial_literacy'], curriculum_overrides: {}
  });
  
  // Keeps curriculum_overrides in sync with the curricula list: every
  // curriculum beyond the first (the item's "home") gets an override entry
  // (seeded with the item's current grade range so it's explicit from the
  // start, not an empty object that silently rides the home range);
  // unticking a curriculum drops its override.
  const handleCurriculaChange = (nextCurricula, setForm) => {
    setForm(prev => {
      const nextOverrides = {};
      nextCurricula.slice(1).forEach(cid => {
        nextOverrides[cid] = prev.curriculum_overrides?.[cid] || { min_grade: prev.min_grade, max_grade: prev.max_grade };
      });
      return { ...prev, curricula: nextCurricula, curriculum_overrides: nextOverrides };
    });
  };
  
  // Blocks saving a subtopic/content item until every secondary curriculum
  // has a placement (topic, and subtopic for content) chosen.
  const validateCurriculumOverrides = (form, needsSubtopic) => {
    for (const cid of (form.curricula || []).slice(1)) {
      if (!form.curriculum_overrides?.[cid]?.parent_id) {
        const name = CURRICULA.find(c => c.id === cid)?.name || cid;
        toast.error(`Choose a ${needsSubtopic ? 'lesson & sub-lesson' : 'lesson'} for ${name} before saving`);
        return false;
      }
    }
    return true;
  };
  
  // Drops the transient `_topic_hint` UI key (used only to drive the Content
  // dialog's cascading Topic→Subtopic pickers) before the overrides are sent
  // to the backend.
  const cleanCurriculumOverrides = (overrides) => {
    const cleaned = {};
    Object.entries(overrides || {}).forEach(([cid, ov]) => {
      const { _topic_hint, ...rest } = ov || {};
      cleaned[cid] = rest;
    });
    return cleaned;
  };
  
  // File refs
  const thumbnailRef = useRef(null);
  const pdfRef = useRef(null);
  const activityRef = useRef(null);
  
  useEffect(() => {
    if (user?.role !== 'admin') {
      toast.error('Admin access required');
      navigate('/dashboard');
      return;
    }
    fetchData();
    
    // Poll for updates every 15 seconds (silent)
    const pollInterval = setInterval(() => fetchData(true), 15000);
    
    // Refresh when tab regains focus
    const handleFocus = () => fetchData(true);
    window.addEventListener('focus', handleFocus);
    
    return () => {
      clearInterval(pollInterval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [user, navigate]);
  
  const fetchData = async (silent = false) => {
    try {
      const [topicsRes, contentRes] = await Promise.all([
        axios.get(`${API}/admin/content/topics`),
        axios.get(`${API}/admin/content/items`)
      ]);
      setTopics(topicsRes.data);
      setAllContent(contentRes.data);
      
      // Restore selections from URL params on initial load
      if (!silent) {
        const topicParam = searchParams.get('topic');
        const subtopicParam = searchParams.get('subtopic');
        if (topicParam) {
          const topic = topicsRes.data.find(t => t.topic_id === topicParam);
          if (topic) {
            setSelectedTopic(topic);
            if (subtopicParam) {
              const subtopic = topic.subtopics?.find(st => st.topic_id === subtopicParam);
              if (subtopic) setSelectedSubtopic(subtopic);
            }
          }
        }
      }
    } catch (error) {
      if (!silent) toast.error('Failed to load data');
    } finally {
      if (!silent) setLoading(false);
    }
  };
  
  // Returns { min, max } grade range effective for the active curriculum
  // filter: the curriculum-specific override when one exists, else the
  // item's own grade range.
  const effectiveGradeRange = (item) => {
    if (curriculumFilter !== 'all' && item?.curriculum_overrides?.[curriculumFilter]) {
      const ov = item.curriculum_overrides[curriculumFilter];
      return { min: ov.min_grade ?? item.min_grade, max: ov.max_grade ?? item.max_grade };
    }
    return { min: item?.min_grade, max: item?.max_grade };
  };

  // Filter helper function - checks if item includes the selected grade
  const matchesGradeFilter = (item) => {
    if (gradeFilter === 'all') return true;
    const grade = parseInt(gradeFilter);
    const { min, max } = effectiveGradeRange(item);
    return min <= grade && max >= grade;
  };

  // Curriculum filter - legacy/untagged items count as Financial Literacy.
  const matchesCurriculumFilter = (item) => {
    if (curriculumFilter === 'all') return true;
    const cur = (item?.curricula && item.curricula.length) ? item.curricula : ['financial_literacy'];
    return cur.includes(curriculumFilter);
  };
  
  // Returns the order to use for the active grade filter.
  // When a grade is selected, prefer grade_orders[grade] (set when admin
  // reorders within a specific grade). Falls back to the global `order`.
  const effectiveOrder = (item) => {
    if (!item) return 0;
    if (gradeFilter !== 'all') {
      const go = item.grade_orders;
      if (go && go[gradeFilter] !== undefined && go[gradeFilter] !== null) {
        return go[gradeFilter];
      }
    }
    return item.order || 0;
  };
  
  // Returns the effective parent_id for a subtopic. A curriculum-specific
  // placement (curriculum_overrides) wins when the curriculum filter is
  // active, otherwise a grade-specific move (grade_parents), otherwise the
  // subtopic's own parent_id.
  const effectiveSubtopicParent = (subtopic) => {
    if (!subtopic) return null;
    if (curriculumFilter !== 'all' && subtopic.curriculum_overrides?.[curriculumFilter]?.parent_id) {
      return subtopic.curriculum_overrides[curriculumFilter].parent_id;
    }
    if (gradeFilter !== 'all' && subtopic.grade_parents?.[gradeFilter]) {
      return subtopic.grade_parents[gradeFilter];
    }
    return subtopic.parent_id;
  };
  
  // Returns the effective topic_id for a content item for the active grade
  // and/or curriculum filter (see effectiveSubtopicParent above).
  const effectiveContentParent = (content) => {
    if (!content) return null;
    if (curriculumFilter !== 'all' && content.curriculum_overrides?.[curriculumFilter]?.parent_id) {
      return content.curriculum_overrides[curriculumFilter].parent_id;
    }
    if (gradeFilter !== 'all' && content.grade_parents?.[gradeFilter]) {
      return content.grade_parents[gradeFilter];
    }
    return content.topic_id;
  };
  
  // Returns the grade-overridden text field for a topic/subtopic when a
  // grade filter is active and an override exists. Falls back to the
  // document's global field.
  const effectiveText = (item, field) => {
    if (!item) return '';
    if (gradeFilter !== 'all') {
      const override = item.grade_overrides?.[gradeFilter];
      if (override && override[field] != null && override[field] !== '') {
        return override[field];
      }
    }
    return item[field] ?? '';
  };
  
  // Returns the override snapshot for the active grade (or null when there is
  // no filter / no override). Useful to decide UI hints like "Reset to global".
  const getCurrentGradeOverride = (item) => {
    if (!item || gradeFilter === 'all') return null;
    return item.grade_overrides?.[gradeFilter] || null;
  };
  
  // Returns a copy of a topic/subtopic with grade overrides applied when a
  // grade filter is active. Keeps the original object untouched, so any
  // per-grade view auto-renders the overridden text without code changes
  // downstream.
  const applyOverrides = (item) => {
    if (!item || gradeFilter === 'all') return item;
    const override = item.grade_overrides?.[gradeFilter];
    if (!override) return item;
    return {
      ...item,
      title: (override.title != null && override.title !== '') ? override.title : item.title,
      description: (override.description != null && override.description !== '') ? override.description : item.description,
      thumbnail: (override.thumbnail != null && override.thumbnail !== '') ? override.thumbnail : item.thumbnail,
    };
  };
  
  // Filtered data based on grade filter. When a grade is selected, subtopics
  // are regrouped under their *effective* parent (grade_parents overrides
  // parent_id) so admins see the per-grade hierarchy.
  const allSubtopics = topics.flatMap(t => t.subtopics || []);
  const filteredTopics = topics.filter(matchesGradeFilter).filter(matchesCurriculumFilter).map(topic => {
    const own = (topic.subtopics || []).filter(matchesGradeFilter).filter(matchesCurriculumFilter);
    if (gradeFilter === 'all' && curriculumFilter === 'all') {
      return { ...topic, subtopics: own };
    }
    const ownIds = new Set(own.map(s => s.topic_id));
    const grafted = allSubtopics.filter(s => {
      if (ownIds.has(s.topic_id) || !matchesGradeFilter(s) || !matchesCurriculumFilter(s)) return false;
      const graftedByCurriculum = curriculumFilter !== 'all' && s.curriculum_overrides?.[curriculumFilter]?.parent_id === topic.topic_id;
      const graftedByGrade = gradeFilter !== 'all' && s.grade_parents?.[gradeFilter] === topic.topic_id;
      return graftedByCurriculum || graftedByGrade;
    });
    const retained = own.filter(s => effectiveSubtopicParent(s) === topic.topic_id);
    const mergedSubtopics = [...retained, ...grafted].map(applyOverrides);
    return { ...applyOverrides(topic), subtopics: mergedSubtopics };
  });
  
  const filteredContent = allContent.filter(matchesGradeFilter).filter(matchesCurriculumFilter).filter(c => {
    if (publishFilter === 'all') return true;
    if (publishFilter === 'live') return c.is_published === true;
    return c.is_published !== true; // 'draft' — anything not explicitly live
  });
  
  // File upload handlers (using chunked upload for production compatibility)
  const uploadThumbnail = async (file, setForm) => {
    try {
      const res = await uploadFile(file, 'thumbnail', '/upload/thumbnail');
      setForm(prev => ({ ...prev, thumbnail: res.url }));
      toast.success('Thumbnail uploaded');
    } catch (error) {
      toast.error(error.response?.data?.detail || error.message || 'Failed to upload thumbnail');
    }
  };
  
  const uploadPdf = async (file) => {
    try {
      const res = await uploadFile(file, 'pdf', '/upload/pdf');
      setContentForm(prev => ({
        ...prev,
        content_data: { ...prev.content_data, pdf_url: res.url }
      }));
      toast.success('PDF uploaded');
    } catch (error) {
      toast.error(error.response?.data?.detail || error.message || 'Failed to upload PDF');
    }
  };
  
  const uploadActivity = async (file) => {
    try {
      const res = await uploadFile(file, 'activity', '/upload/activity');
      setContentForm(prev => ({
        ...prev,
        content_data: { 
          ...prev.content_data, 
          html_url: res.url, 
          html_folder: res.folder,
          html_files: res.html_files || []
        }
      }));
      toast.success(`HTML ZIP uploaded`);
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to upload HTML ZIP');
    }
  };
  
  const uploadHtmlFile = async (file) => {
    try {
      const res = await uploadFile(file, 'activity', '/upload/html');
      setContentForm(prev => ({
        ...prev,
        content_data: { 
          ...prev.content_data, 
          html_url: res.url, 
          html_folder: res.folder,
          html_files: [{ name: 'Index', path: 'index.html', url: res.url }]
        }
      }));
      toast.success('HTML file uploaded');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to upload HTML file');
    }
  };
  
  const uploadVideo = async (file) => {
    try {
      toast.loading('Uploading video...', { id: 'video-upload' });
      const res = await uploadFile(file, 'video', '/upload/video', (progress) => {
        toast.loading(`Uploading video... ${progress}%`, { id: 'video-upload' });
      });
      setContentForm(prev => ({
        ...prev,
        content_data: { ...prev.content_data, video_url: res.url }
      }));
      toast.success('Video uploaded', { id: 'video-upload' });
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to upload video', { id: 'video-upload' });
    }
  };
  
  // CRUD operations
  const saveTopic = async () => {
    try {
      if (editingItem) {
        // When grade filter active, save as per-grade override only.
        const payload = { ...topicForm, curriculum_overrides: cleanCurriculumOverrides(topicForm.curriculum_overrides) };
        if (gradeFilter !== 'all') payload.grade = gradeFilter;
        await axios.put(`${API}/admin/content/topics/${editingItem.topic_id}`, payload);
        toast.success(gradeFilter === 'all'
          ? 'Chapter updated'
          : `Chapter updated for ${gradeFilterOptions.find(o => o.value === gradeFilter)?.label} only`);
      } else {
        await axios.post(`${API}/admin/content/topics`, { ...topicForm, curriculum_overrides: cleanCurriculumOverrides(topicForm.curriculum_overrides), parent_id: null });
        toast.success('Chapter created');
      }
      setShowTopicDialog(false);
      setEditingItem(null);
      setTopicForm({ title: '', description: '', thumbnail: '', min_grade: 0, max_grade: 5, curricula: ['financial_literacy'], curriculum_overrides: {} });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to save topic');
    }
  };
  
  const saveSubtopic = async () => {
    if (!selectedTopic) {
      toast.error('Please select a topic first');
      return;
    }
    if (!validateCurriculumOverrides(subtopicForm, false)) return;
    try {
      if (editingItem) {
        const payload = { ...subtopicForm, curriculum_overrides: cleanCurriculumOverrides(subtopicForm.curriculum_overrides) };
        if (gradeFilter !== 'all') payload.grade = gradeFilter;
        await axios.put(`${API}/admin/content/topics/${editingItem.topic_id}`, payload);
        toast.success(gradeFilter === 'all'
          ? 'Lesson updated'
          : `Lesson updated for ${gradeFilterOptions.find(o => o.value === gradeFilter)?.label} only`);
      } else {
        await axios.post(`${API}/admin/content/topics`, { ...subtopicForm, curriculum_overrides: cleanCurriculumOverrides(subtopicForm.curriculum_overrides), parent_id: selectedTopic.topic_id });
        toast.success('Lesson created');
      }
      setShowSubtopicDialog(false);
      setEditingItem(null);
      setSubtopicForm({ title: '', description: '', thumbnail: '', min_grade: 0, max_grade: 5, curricula: ['financial_literacy'], curriculum_overrides: {} });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to save subtopic');
    }
  };
  
  // Clear per-grade override (revert that grade's title/desc/thumb to the global value).
  const clearGradeOverride = async (topicId) => {
    if (gradeFilter === 'all') return;
    try {
      await axios.put(`${API}/admin/content/topics/${topicId}`, {
        grade: gradeFilter,
        grade_overrides_clear: true,
      });
      toast.success(`Reverted ${gradeFilterOptions.find(o => o.value === gradeFilter)?.label} to global values`);
      setShowTopicDialog(false);
      setShowSubtopicDialog(false);
      setEditingItem(null);
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to reset override');
    }
  };
  
  const saveContent = async () => {
    if (!selectedSubtopic) {
      toast.error('Please select a subtopic first');
      return;
    }
    if (!validateCurriculumOverrides(contentForm, true)) return;
    try {
      const data = { ...contentForm, curriculum_overrides: cleanCurriculumOverrides(contentForm.curriculum_overrides), topic_id: selectedSubtopic.topic_id };
      if (editingItem) {
        await axios.put(`${API}/admin/content/items/${editingItem.content_id}`, data);
        toast.success('Content updated');
      } else {
        await axios.post(`${API}/admin/content/items`, data);
        toast.success('Content created');
      }
      setShowContentDialog(false);
      setEditingItem(null);
      setContentForm({
        title: '', description: '', content_type: 'worksheet', thumbnail: '',
        min_grade: 0, max_grade: 5, reward_coins: 5, is_published: false, is_mandatory: true, content_data: {},
        visible_to: ['child'],
        curricula: ['financial_literacy'], curriculum_overrides: {}
      });
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to save content');
    }
  };
  
  const deleteTopic = async (topicId, isSubtopic = false) => {
    if (!confirm(`Delete this ${isSubtopic ? 'sub-lesson' : 'lesson'} and all its content?`)) return;
    try {
      await axios.delete(`${API}/admin/content/topics/${topicId}`);
      toast.success(`${isSubtopic ? 'Lesson' : 'Chapter'} deleted`);
      if (isSubtopic && selectedSubtopic?.topic_id === topicId) setSelectedSubtopic(null);
      if (!isSubtopic && selectedTopic?.topic_id === topicId) {
        setSelectedTopic(null);
        setSelectedSubtopic(null);
      }
      fetchData();
    } catch (error) {
      toast.error('Failed to delete');
    }
  };
  
  const deleteContent = async (contentId) => {
    if (!confirm('Delete this content?')) return;
    try {
      await axios.delete(`${API}/admin/content/items/${contentId}`);
      toast.success('Content deleted');
      fetchData();
    } catch (error) {
      toast.error('Failed to delete content');
    }
  };
  
  const duplicateContent = async (contentId) => {
    try {
      const res = await axios.post(`${API}/admin/content/items/${contentId}/duplicate`);
      toast.success('Content duplicated — edit the copy as needed');
      await fetchData();
      if (res.data?.item) openEditContent(res.data.item);
    } catch (error) {
      toast.error('Failed to duplicate content');
    }
  };
  
  const togglePublish = async (contentId) => {
    try {
      const res = await axios.post(`${API}/admin/content/items/${contentId}/toggle-publish`);
      toast.success(res.data.message);
      fetchData();
    } catch (error) {
      toast.error('Failed to toggle publish status');
    }
  };

  const toggleMandatory = async (contentId) => {
    try {
      const res = await axios.post(`${API}/admin/content/items/${contentId}/toggle-mandatory`);
      toast.success(res.data.message);
      fetchData();
    } catch (error) {
      toast.error('Failed to toggle mandatory status');
    }
  };
  
  const moveContent = async (contentId, direction) => {
    const subtopicContentList = allContent
      .filter(c => c.topic_id === selectedSubtopic?.topic_id)
      .sort((a, b) => effectiveOrder(a) - effectiveOrder(b));
    
    const index = subtopicContentList.findIndex(c => c.content_id === contentId);
    const newIndex = index + direction;
    
    if (newIndex < 0 || newIndex >= subtopicContentList.length) return;
    
    const newItems = [...subtopicContentList];
    [newItems[index], newItems[newIndex]] = [newItems[newIndex], newItems[index]];
    
    const reorderData = newItems.map((item, i) => ({ id: item.content_id, order: i }));
    const payload = { items: reorderData };
    if (gradeFilter !== 'all') payload.grade = gradeFilter;
    
    try {
      await axios.post(`${API}/admin/content/items/reorder`, payload);
      fetchData();
    } catch (error) {
      toast.error('Failed to reorder');
    }
  };
  
  // Move topic up or down
  const moveTopic = async (topicId, direction) => {
    const parentTopics = [...topics].sort((a, b) => effectiveOrder(a) - effectiveOrder(b));
    const index = parentTopics.findIndex(t => t.topic_id === topicId);
    const newIndex = index + direction;
    
    if (newIndex < 0 || newIndex >= parentTopics.length) return;
    
    const newItems = [...parentTopics];
    [newItems[index], newItems[newIndex]] = [newItems[newIndex], newItems[index]];
    
    const reorderData = newItems.map((item, i) => ({ id: item.topic_id, order: i }));
    const payload = { items: reorderData };
    if (gradeFilter !== 'all') payload.grade = gradeFilter;
    
    try {
      await axios.post(`${API}/admin/content/topics/reorder`, payload);
      toast.success('Chapters reordered');
      fetchData();
    } catch (error) {
      toast.error('Failed to reorder topics');
    }
  };
  
  // Move subtopic up or down
  const moveSubtopic = async (subtopicId, direction) => {
    const subtopicsList = [...selectedTopicSubtopics].sort((a, b) => effectiveOrder(a) - effectiveOrder(b));
    const index = subtopicsList.findIndex(s => s.topic_id === subtopicId);
    const newIndex = index + direction;
    
    if (newIndex < 0 || newIndex >= subtopicsList.length) return;
    
    const newItems = [...subtopicsList];
    [newItems[index], newItems[newIndex]] = [newItems[newIndex], newItems[index]];
    
    const reorderData = newItems.map((item, i) => ({ id: item.topic_id, order: i }));
    const payload = { items: reorderData };
    if (gradeFilter !== 'all') payload.grade = gradeFilter;
    
    try {
      await axios.post(`${API}/admin/content/topics/reorder`, payload);
      toast.success('Lessons reordered');
      fetchData();
    } catch (error) {
      toast.error('Failed to reorder subtopics');
    }
  };

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Handle topic drag end
  const handleTopicDragEnd = async (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const sortedTopics = [...topics].sort((a, b) => effectiveOrder(a) - effectiveOrder(b));
    const oldIndex = sortedTopics.findIndex(t => t.topic_id === active.id);
    const newIndex = sortedTopics.findIndex(t => t.topic_id === over.id);

    const newItems = arrayMove(sortedTopics, oldIndex, newIndex);
    
    // Optimistically update UI - write to global order when no grade filter,
    // otherwise to grade_orders[gradeFilter]
    if (gradeFilter === 'all') {
      setTopics(newItems.map((item, i) => ({ ...item, order: i })));
    } else {
      setTopics(newItems.map((item, i) => ({
        ...item,
        grade_orders: { ...(item.grade_orders || {}), [gradeFilter]: i }
      })));
    }

    const reorderData = newItems.map((item, i) => ({ id: item.topic_id, order: i }));
    const payload = { items: reorderData };
    if (gradeFilter !== 'all') payload.grade = gradeFilter;
    try {
      await axios.post(`${API}/admin/content/topics/reorder`, payload);
      toast.success('Chapters reordered');
    } catch (error) {
      toast.error('Failed to reorder topics');
      fetchData(); // Revert on error
    }
  };

  // Handle subtopic drag end
  const handleSubtopicDragEnd = async (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !selectedTopic) return;

    const sortedSubtopics = [...selectedTopicSubtopics].sort((a, b) => effectiveOrder(a) - effectiveOrder(b));
    const oldIndex = sortedSubtopics.findIndex(s => s.topic_id === active.id);
    const newIndex = sortedSubtopics.findIndex(s => s.topic_id === over.id);

    const newItems = arrayMove(sortedSubtopics, oldIndex, newIndex);

    const reorderData = newItems.map((item, i) => ({ id: item.topic_id, order: i }));
    const payload = { items: reorderData };
    if (gradeFilter !== 'all') payload.grade = gradeFilter;
    try {
      await axios.post(`${API}/admin/content/topics/reorder`, payload);
      toast.success('Lessons reordered');
      fetchData(); // Refresh to sync
    } catch (error) {
      toast.error('Failed to reorder subtopics');
      fetchData(); // Revert on error
    }
  };

  // Handle content drag end for lesson plan
  const handleContentDragEnd = async (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const sortedContent = [...subtopicContent];
    const oldIndex = sortedContent.findIndex(c => c.content_id === active.id);
    const newIndex = sortedContent.findIndex(c => c.content_id === over.id);

    const newItems = arrayMove(sortedContent, oldIndex, newIndex);
    
    // Optimistically update UI. Use effectiveContentParent so items that were
    // grade-moved *into* this subtopic (their global topic_id still points to
    // the origin) are correctly excluded from "otherContent" — otherwise they
    // get counted twice, appearing as duplicates in the list.
    setAllContent(prev => {
      const otherContent = prev.filter(c => effectiveContentParent(c) !== selectedSubtopic?.topic_id);
      const updated = gradeFilter === 'all'
        ? newItems.map((item, i) => ({ ...item, order: i }))
        : newItems.map((item, i) => ({
            ...item,
            grade_orders: { ...(item.grade_orders || {}), [gradeFilter]: i }
          }));
      return [...otherContent, ...updated];
    });

    const reorderData = newItems.map((item, i) => ({ id: item.content_id, order: i }));
    const payload = { items: reorderData };
    if (gradeFilter !== 'all') payload.grade = gradeFilter;
    try {
      await axios.post(`${API}/admin/content/items/reorder`, payload);
      toast.success('Content reordered');
      fetchData(); // Re-sync from server so any stale rows self-heal
    } catch (error) {
      toast.error('Failed to reorder content');
      fetchData(); // Revert on error
    }
  };

  // Open move subtopic dialog
  const openMoveSubtopic = (subtopic) => {
    setItemToMove(subtopic);
    setMoveTargetId('');
    setShowMoveSubtopicDialog(true);
  };

  // Move subtopic to another topic
  const moveSubtopicToTopic = async () => {
    if (!itemToMove || !moveTargetId) return;
    
    try {
      const payload = { new_parent_id: moveTargetId };
      if (gradeFilter !== 'all') payload.grade = gradeFilter;
      await axios.post(`${API}/admin/content/subtopics/${itemToMove.topic_id}/move`, payload);
      toast.success(gradeFilter === 'all'
        ? 'Lesson moved successfully'
        : `Lesson moved for ${gradeFilterOptions.find(o => o.value === gradeFilter)?.label} only`);
      setShowMoveSubtopicDialog(false);
      setItemToMove(null);
      setMoveTargetId('');
      setSelectedTopic(null);
      setSelectedSubtopic(null);
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to move subtopic');
    }
  };

  // Open move content dialog
  const openMoveContent = (content) => {
    setItemToMove(content);
    setMoveTargetId('');
    setShowMoveContentDialog(true);
  };

  // Bulk move selected content items
  const bulkMoveContent = async () => {
    if (!bulkMoveTargetId || selectedContentIds.size === 0) return;
    try {
      const payload = { content_ids: [...selectedContentIds], new_topic_id: bulkMoveTargetId };
      if (gradeFilter !== 'all') payload.grade = gradeFilter;
      const res = await axios.post(`${API}/admin/content/items/bulk-move`, payload);
      toast.success(res.data.message || `Moved ${selectedContentIds.size} item(s)`);
      setShowBulkMoveDialog(false);
      setBulkMoveTargetId('');
      setSelectedContentIds(new Set());
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Bulk move failed');
    }
  };

  // Move content to another topic/subtopic
  const moveContentToTopic = async () => {
    if (!itemToMove || !moveTargetId) return;
    
    try {
      const payload = { new_topic_id: moveTargetId };
      if (gradeFilter !== 'all') payload.grade = gradeFilter;
      await axios.post(`${API}/admin/content/items/${itemToMove.content_id}/move`, payload);
      toast.success(gradeFilter === 'all'
        ? 'Content moved successfully'
        : `Content moved for ${gradeFilterOptions.find(o => o.value === gradeFilter)?.label} only`);
      setShowMoveContentDialog(false);
      setItemToMove(null);
      setMoveTargetId('');
      fetchData();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to move content');
    }
  };

  // Get all subtopics for content move dropdown
  const getAllSubtopics = () => {
    const subtopics = [];
    topics.forEach(topic => {
      if (topic.subtopics) {
        topic.subtopics.forEach(sub => {
          subtopics.push({
            ...sub,
            parentTitle: topic.title
          });
        });
      }
    });
    return subtopics;
  };
  
  const openEditTopic = (topic) => {
    setEditingItem(topic);
    // When grade filter is active, pre-fill from grade override (falls back
    // to global). Saving will then write to grade_overrides[grade] only.
    const override = (gradeFilter !== 'all' && topic.grade_overrides?.[gradeFilter]) || null;
    setTopicForm({
      title: override?.title ?? topic.title,
      description: override?.description ?? topic.description,
      thumbnail: (override?.thumbnail ?? topic.thumbnail) || '',
      min_grade: topic.min_grade,
      max_grade: topic.max_grade,
      curricula: topic.curricula || ['financial_literacy'],
      curriculum_overrides: topic.curriculum_overrides || {}
    });
    setShowTopicDialog(true);
  };
  
  const openEditSubtopic = (subtopic) => {
    setEditingItem(subtopic);
    const override = (gradeFilter !== 'all' && subtopic.grade_overrides?.[gradeFilter]) || null;
    setSubtopicForm({
      title: override?.title ?? subtopic.title,
      description: override?.description ?? subtopic.description,
      thumbnail: (override?.thumbnail ?? subtopic.thumbnail) || '',
      min_grade: subtopic.min_grade,
      max_grade: subtopic.max_grade,
      curricula: subtopic.curricula || ['financial_literacy'],
      curriculum_overrides: subtopic.curriculum_overrides || {}
    });
    setShowSubtopicDialog(true);
  };
  
  const openEditContent = (content) => {
    setEditingItem(content);
    setContentForm({
      title: content.title,
      description: content.description,
      content_type: content.content_type,
      thumbnail: content.thumbnail || '',
      min_grade: content.min_grade,
      max_grade: content.max_grade,
      reward_coins: content.reward_coins,
      is_published: content.is_published || false,
      is_mandatory: content.is_mandatory !== false, // default true
      content_data: content.content_data || {},
      visible_to: content.visible_to || ['child'],
      curricula: content.curricula || ['financial_literacy'],
      curriculum_overrides: content.curriculum_overrides || {}
    });
    setShowContentDialog(true);
  };
  
  const getContentTypeConfig = (type) => CONTENT_TYPES.find(t => t.value === type) || CONTENT_TYPES[0];
  
  const subtopicContent = selectedSubtopic 
    ? filteredContent.filter(c => effectiveContentParent(c) === selectedSubtopic.topic_id).sort((a, b) => effectiveOrder(a) - effectiveOrder(b))
    : [];
  
  // Subtopics under the currently selected topic, respecting grade-specific
  // moves (some subtopics may have been moved into this topic only for the
  // active grade). Comes from `filteredTopics` so it stays consistent with
  // the topic list rendering.
  const selectedTopicSubtopics = selectedTopic
    ? (filteredTopics.find(t => t.topic_id === selectedTopic.topic_id)?.subtopics || [])
    : [];
  
  // Grade options for filter
  const gradeFilterOptions = [
    { value: 'all', label: 'All Grades' },
    { value: '0', label: 'Kindergarten' },
    { value: '1', label: 'Grade 1' },
    { value: '2', label: 'Grade 2' },
    { value: '3', label: 'Grade 3' },
    { value: '4', label: 'Grade 4' },
    { value: '5', label: 'Grade 5' },
    { value: '6', label: 'Grade 6' },
    { value: '7', label: 'Grade 7' },
    { value: '8', label: 'Grade 8' },
    { value: '9', label: 'Grade 9' },
    { value: '10', label: 'Grade 10' },
    { value: '11', label: 'Grade 11' },
    { value: '12', label: 'Grade 12' },
  ];
  
  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full"></div>
      </div>
    );
  }
  
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b shadow-sm sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link to="/admin" className="p-2 hover:bg-gray-100 rounded-lg">
              <ChevronLeft className="w-5 h-5 text-gray-600" />
            </Link>
            <div className="flex items-center gap-2">
              <Library className="w-6 h-6 text-blue-600" />
              <h1 className="text-xl font-semibold text-gray-800">Content Management</h1>
            </div>
          </div>
          
          {/* Grade Filter */}
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-sm text-gray-600 font-medium">Filter by Grade:</span>
            <Select value={gradeFilter} onValueChange={setGradeFilter}>
              <SelectTrigger className="w-40" data-testid="grade-filter-select">
                <SelectValue placeholder="All Grades" />
              </SelectTrigger>
              <SelectContent>
                {gradeFilterOptions.map(opt => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {gradeFilter !== 'all' && (
              <Button variant="ghost" size="sm" onClick={() => setGradeFilter('all')}>
                <X className="w-4 h-4 mr-1" /> Clear
              </Button>
            )}

            <span className="text-sm text-gray-600 font-medium ml-4">Status:</span>
            <Select value={publishFilter} onValueChange={setPublishFilter}>
              <SelectTrigger className="w-36" data-testid="publish-filter-select">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All content</SelectItem>
                <SelectItem value="live">Live only</SelectItem>
                <SelectItem value="draft">Draft only</SelectItem>
              </SelectContent>
            </Select>
            {publishFilter !== 'all' && (
              <Button variant="ghost" size="sm" onClick={() => setPublishFilter('all')}>
                <X className="w-4 h-4 mr-1" /> Clear
              </Button>
            )}

            <span className="text-sm text-gray-600 font-medium ml-4">Curriculum:</span>
            <Select value={curriculumFilter} onValueChange={setCurriculumFilter}>
              <SelectTrigger className="w-56" data-testid="curriculum-filter-select">
                <SelectValue placeholder="All Curriculums" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Curriculums</SelectItem>
                {CURRICULA.map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {curriculumFilter !== 'all' && (
              <Button variant="ghost" size="sm" onClick={() => setCurriculumFilter('all')}>
                <X className="w-4 h-4 mr-1" /> Clear
              </Button>
            )}
          </div>
        </div>
      </header>
      
      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 py-6">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="grid w-full grid-cols-5 h-12">
            <TabsTrigger value="repository" className="flex items-center gap-2">
              <Database className="w-4 h-4" />
              <span className="hidden sm:inline">Repository</span>
              <span className="sm:hidden">Repo</span>
            </TabsTrigger>
            <TabsTrigger value="topics" className="flex items-center gap-2">
              <FolderOpen className="w-4 h-4" />
              <span className="hidden sm:inline">1. Chapters</span>
              <span className="sm:hidden">Chapters</span>
            </TabsTrigger>
            <TabsTrigger value="subtopics" className="flex items-center gap-2">
              <Layers className="w-4 h-4" />
              <span className="hidden sm:inline">2. Lessons</span>
              <span className="sm:hidden">Lessons</span>
            </TabsTrigger>
            <TabsTrigger value="lesson-plan" className="flex items-center gap-2">
              <ListOrdered className="w-4 h-4" />
              <span className="hidden sm:inline">3. Chapter Plan</span>
              <span className="sm:hidden">Plan</span>
            </TabsTrigger>
            <TabsTrigger value="content" className="flex items-center gap-2">
              <FileText className="w-4 h-4" />
              <span className="hidden sm:inline">4. Add Content</span>
              <span className="sm:hidden">Content</span>
            </TabsTrigger>
          </TabsList>
          
          {/* Repository View - All Content at a Glance */}
          <TabsContent value="repository" className="space-y-4">
            <div className="bg-white rounded-xl border shadow-sm p-6">
              <div className="flex flex-col gap-4 mb-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-800">Content Repository</h2>
                    <p className="text-sm text-gray-500">Browse and search all subtopics and content in one place</p>
                  </div>
                </div>
                
                {/* Search and Filters */}
                <div className="flex flex-wrap gap-3 items-center">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <Input
                      placeholder="Search by title or description..."
                      value={repoSearchQuery}
                      onChange={(e) => setRepoSearchQuery(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                  
                  <Select value={repoTypeFilter} onValueChange={setRepoTypeFilter}>
                    <SelectTrigger className="w-[140px]">
                      <SelectValue placeholder="Type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Types</SelectItem>
                      <SelectItem value="subtopic">Lessons</SelectItem>
                      <SelectItem value="content">Content</SelectItem>
                    </SelectContent>
                  </Select>
                  
                  <Select value={repoTopicFilter} onValueChange={setRepoTopicFilter}>
                    <SelectTrigger className="w-[180px]">
                      <SelectValue placeholder="Chapter" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Chapters</SelectItem>
                      {topics.map(topic => (
                        <SelectItem key={topic.topic_id} value={topic.topic_id}>
                          {topic.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select value={repoContentTypeFilter} onValueChange={setRepoContentTypeFilter}>
                    <SelectTrigger className="w-[170px]" data-testid="repo-content-type-filter">
                      <SelectValue placeholder="Content Type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Content Types</SelectItem>
                      {CONTENT_TYPES.map(ct => (
                        <SelectItem key={ct.value} value={ct.value}>{ct.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  
                  {(repoSearchQuery || repoTypeFilter !== 'all' || repoTopicFilter !== 'all' || repoContentTypeFilter !== 'all') && (
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      onClick={() => { setRepoSearchQuery(''); setRepoTypeFilter('all'); setRepoTopicFilter('all'); setRepoContentTypeFilter('all'); }}
                    >
                      <X className="w-4 h-4 mr-1" /> Clear Filters
                    </Button>
                  )}
                </div>
              </div>
              
              {/* Repository Table */}
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="text-left text-xs font-medium text-gray-500 uppercase tracking-wider px-4 py-3">Type</th>
                      <th className="text-left text-xs font-medium text-gray-500 uppercase tracking-wider px-4 py-3">Title</th>
                      <th className="text-left text-xs font-medium text-gray-500 uppercase tracking-wider px-4 py-3 hidden md:table-cell">Chapter</th>
                      <th className="text-left text-xs font-medium text-gray-500 uppercase tracking-wider px-4 py-3 hidden lg:table-cell">Lesson</th>
                      <th className="text-left text-xs font-medium text-gray-500 uppercase tracking-wider px-4 py-3">Grade</th>
                      <th className="text-left text-xs font-medium text-gray-500 uppercase tracking-wider px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {/* Subtopics — hidden when filtering by a specific content type since subtopics have no content_type */}
                    {(repoTypeFilter === 'all' || repoTypeFilter === 'subtopic') && repoContentTypeFilter === 'all' && 
                      topics
                        .filter(t => repoTopicFilter === 'all' || t.topic_id === repoTopicFilter)
                        .filter(matchesGradeFilter)
                        .flatMap(topic => 
                          (topic.subtopics || [])
                            .filter(matchesGradeFilter)
                            .filter(sub => 
                              !repoSearchQuery || 
                              sub.title.toLowerCase().includes(repoSearchQuery.toLowerCase()) ||
                              (sub.description && sub.description.toLowerCase().includes(repoSearchQuery.toLowerCase()))
                            )
                            .map(subtopic => ({ ...subtopic, parentTopic: topic }))
                        )
                        .map(subtopic => (
                          <tr key={`sub-${subtopic.topic_id}`} className="hover:bg-gray-50">
                            <td className="px-4 py-3">
                              <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full bg-green-100 text-green-700">
                                <Layers className="w-3 h-3" /> Lesson
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                {subtopic.thumbnail ? (
                                  <img src={getAssetUrl(subtopic.thumbnail)} alt="" className="w-10 h-8 rounded object-cover border" />
                                ) : (
                                  <div className="w-10 h-8 rounded bg-green-100 flex items-center justify-center">
                                    <Layers className="w-4 h-4 text-green-500" />
                                  </div>
                                )}
                                <div>
                                  <p className="font-medium text-gray-800 text-sm">{subtopic.title}</p>
                                  <p className="text-xs text-gray-500 line-clamp-1">{subtopic.description}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-600 hidden md:table-cell">{subtopic.parentTopic.title}</td>
                            <td className="px-4 py-3 text-sm text-gray-400 hidden lg:table-cell">—</td>
                            <td className="px-4 py-3">
                              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 font-medium">
                                {subtopic.min_grade === 0 ? 'K' : subtopic.min_grade}-{subtopic.max_grade}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1">
                                <Button 
                                  size="sm" 
                                  variant="ghost" 
                                  onClick={() => { 
                                    setSelectedTopic(subtopic.parentTopic); 
                                    openEditSubtopic(subtopic); 
                                  }}
                                >
                                  <Edit2 className="w-3 h-3" />
                                </Button>
                                <Button 
                                  size="sm" 
                                  variant="ghost" 
                                  className="text-red-500 hover:text-red-600" 
                                  onClick={() => deleteTopic(subtopic.topic_id, true)}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))
                    }
                    
                    {/* Content Items */}
                    {(repoTypeFilter === 'all' || repoTypeFilter === 'content') && 
                      filteredContent
                        .filter(content => {
                          // Filter by content_type
                          if (repoContentTypeFilter !== 'all' && content.content_type !== repoContentTypeFilter) {
                            return false;
                          }
                          // Find parent subtopic and topic
                          let parentSubtopic = null;
                          let parentTopic = null;
                          for (const topic of topics) {
                            const sub = topic.subtopics?.find(s => s.topic_id === content.topic_id);
                            if (sub) {
                              parentSubtopic = sub;
                              parentTopic = topic;
                              break;
                            }
                          }
                          
                          // Filter by topic
                          if (repoTopicFilter !== 'all' && parentTopic?.topic_id !== repoTopicFilter) {
                            return false;
                          }
                          
                          // Filter by search
                          if (repoSearchQuery) {
                            const query = repoSearchQuery.toLowerCase();
                            return content.title.toLowerCase().includes(query) || 
                                   (content.description && content.description.toLowerCase().includes(query));
                          }
                          
                          return true;
                        })
                        .map(content => {
                          // Find parent subtopic and topic
                          let parentSubtopic = null;
                          let parentTopic = null;
                          for (const topic of topics) {
                            const sub = topic.subtopics?.find(s => s.topic_id === content.topic_id);
                            if (sub) {
                              parentSubtopic = sub;
                              parentTopic = topic;
                              break;
                            }
                          }
                          
                          const typeConfig = getContentTypeConfig(content.content_type);
                          const TypeIcon = typeConfig.icon;
                          
                          return (
                            <tr key={`content-${content.content_id}`} className="hover:bg-gray-50">
                              <td className="px-4 py-3">
                                <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full ${typeConfig.color}`}>
                                  <TypeIcon className="w-3 h-3" /> {typeConfig.label}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-3">
                                  {content.thumbnail ? (
                                    <img src={getAssetUrl(content.thumbnail)} alt="" className="w-10 h-8 rounded object-cover border" />
                                  ) : (
                                    <div className={`w-10 h-8 rounded flex items-center justify-center ${typeConfig.color.replace('text-', 'bg-').replace('100', '50')}`}>
                                      <TypeIcon className="w-4 h-4" />
                                    </div>
                                  )}
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <p className="font-medium text-gray-800 text-sm">{content.title}</p>
                                      {content.is_published ? (
                                        <Eye className="w-3 h-3 text-green-500" />
                                      ) : (
                                        <EyeOff className="w-3 h-3 text-gray-400" />
                                      )}
                                    </div>
                                    <p className="text-xs text-gray-500 line-clamp-1">{content.description}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-sm text-gray-600 hidden md:table-cell">{parentTopic?.title || '—'}</td>
                              <td className="px-4 py-3 text-sm text-gray-600 hidden lg:table-cell">{parentSubtopic?.title || '—'}</td>
                              <td className="px-4 py-3">
                                <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 font-medium">
                                  {content.min_grade === 0 ? 'K' : content.min_grade}-{content.max_grade}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-1">
                                  {content.content_data?.pdf_url && (
                                    <Button 
                                      size="sm" 
                                      variant="ghost" 
                                      className="text-blue-500"
                                      onClick={() => window.open(getAssetUrl(content.content_data.pdf_url), '_blank')}
                                    >
                                      <Eye className="w-3 h-3" />
                                    </Button>
                                  )}
                                  {content.content_data?.html_url && (
                                    <Button 
                                      size="sm" 
                                      variant="ghost" 
                                      className="text-blue-500"
                                      onClick={() => window.open(getAssetUrl(content.content_data.html_url), '_blank')}
                                    >
                                      <Eye className="w-3 h-3" />
                                    </Button>
                                  )}
                                  {content.content_data?.html_folder && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="text-green-600"
                                      title="Download activity files"
                                      onClick={() => window.open(`${API}/download/activity/${content.content_data.html_folder}`, '_blank')}
                                    >
                                      <Download className="w-3 h-3" />
                                    </Button>
                                  )}
                                  {content.content_data?.html_url && !content.content_data?.html_folder && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="text-green-600"
                                      title="Download HTML file"
                                      onClick={() => {
                                        const a = document.createElement('a');
                                        a.href = getAssetUrl(content.content_data.html_url);
                                        a.download = `${content.title || 'activity'}.html`;
                                        a.click();
                                      }}
                                    >
                                      <Download className="w-3 h-3" />
                                    </Button>
                                  )}
                                  {content.content_data?.video_url && (
                                    <Button 
                                      size="sm" 
                                      variant="ghost" 
                                      className="text-blue-500"
                                      onClick={() => window.open(getAssetUrl(content.content_data.video_url), '_blank')}
                                    >
                                      <Eye className="w-3 h-3" />
                                    </Button>
                                  )}
                                  <Button 
                                    size="sm" 
                                    variant="ghost" 
                                    onClick={() => { 
                                      if (parentTopic && parentSubtopic) {
                                        setSelectedTopic(parentTopic);
                                        setSelectedSubtopic(parentSubtopic);
                                      }
                                      openEditContent(content); 
                                    }}
                                  >
                                    <Edit2 className="w-3 h-3" />
                                  </Button>
                                  <Button 
                                    size="sm" 
                                    variant="ghost" 
                                    className="text-red-500 hover:text-red-600" 
                                    onClick={() => deleteContent(content.content_id)}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                    }
                    
                    {/* Empty State */}
                    {((repoTypeFilter === 'all' || repoTypeFilter === 'subtopic') && 
                      (repoContentTypeFilter !== 'all' ||
                       topics.filter(t => repoTopicFilter === 'all' || t.topic_id === repoTopicFilter)
                        .flatMap(t => t.subtopics || [])
                        .filter(matchesGradeFilter)
                        .filter(sub => !repoSearchQuery || sub.title.toLowerCase().includes(repoSearchQuery.toLowerCase())).length === 0)) &&
                     ((repoTypeFilter === 'all' || repoTypeFilter === 'content') && 
                      filteredContent.filter(c => {
                        if (repoContentTypeFilter !== 'all' && c.content_type !== repoContentTypeFilter) return false;
                        if (repoTopicFilter !== 'all') {
                          const parentTopic = topics.find(t => t.subtopics?.some(s => s.topic_id === c.topic_id));
                          if (parentTopic?.topic_id !== repoTopicFilter) return false;
                        }
                        if (repoSearchQuery) {
                          return c.title.toLowerCase().includes(repoSearchQuery.toLowerCase());
                        }
                        return true;
                      }).length === 0) && (
                      <tr>
                        <td colSpan={6} className="px-4 py-12 text-center text-gray-500">
                          <Database className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                          <p>No items found matching your filters</p>
                          <Button 
                            variant="link" 
                            className="mt-2"
                            onClick={() => { setRepoSearchQuery(''); setRepoTypeFilter('all'); setRepoTopicFilter('all'); setRepoContentTypeFilter('all'); setGradeFilter('all'); }}
                          >
                            Clear all filters
                          </Button>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              
              {/* Stats Summary */}
              <div className="mt-4 flex gap-4 text-sm text-gray-500">
                <span className="flex items-center gap-1">
                  <FolderOpen className="w-4 h-4" /> {topics.length} Chapters
                </span>
                <span className="flex items-center gap-1">
                  <Layers className="w-4 h-4" /> {topics.reduce((acc, t) => acc + (t.subtopics?.length || 0), 0)} Lessons
                </span>
                <span className="flex items-center gap-1">
                  <FileText className="w-4 h-4" /> {allContent.length} Content Items
                </span>
              </div>
            </div>
          </TabsContent>
          
          {/* Step 1: Topics */}
          <TabsContent value="topics" className="space-y-4">
            <div className="bg-white rounded-xl border shadow-sm p-6">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-lg font-semibold text-gray-800">Step 1: Manage Chapters</h2>
                  <p className="text-sm text-gray-500">
                    {gradeFilter === 'all'
                      ? 'Drag and drop to reorder your learning topics'
                      : `Drag and drop to reorder topics for ${gradeFilterOptions.find(o => o.value === gradeFilter)?.label}. Order is saved for this grade only.`}
                  </p>
                </div>
                <Button onClick={() => { setEditingItem(null); setTopicForm({ title: '', description: '', thumbnail: '', min_grade: 0, max_grade: 5, curricula: ['financial_literacy'], curriculum_overrides: {} }); setShowTopicDialog(true); }}>
                  <Plus className="w-4 h-4 mr-2" /> Add Chapter
                </Button>
              </div>
              
              {filteredTopics.length === 0 ? (
                <div className="text-center py-12 text-gray-500">
                  <FolderOpen className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p>{gradeFilter === 'all' ? 'No topics yet. Create your first topic to get started!' : `No topics found for ${gradeFilterOptions.find(o => o.value === gradeFilter)?.label || 'selected grade'}.`}</p>
                </div>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleTopicDragEnd}
                >
                  <SortableContext
                    items={[...filteredTopics].sort((a, b) => effectiveOrder(a) - effectiveOrder(b)).map(t => t.topic_id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-3">
                      {[...filteredTopics].sort((a, b) => effectiveOrder(a) - effectiveOrder(b)).map((topic) => (
                        <SortableTopicItem
                          key={topic.topic_id}
                          topic={topic}
                          isSelected={selectedTopic?.topic_id === topic.topic_id}
                          onSelect={() => { setSelectedTopic(topic); setSelectedSubtopic(null); }}
                          onEdit={() => openEditTopic(topic)}
                          onDelete={() => deleteTopic(topic.topic_id)}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              )}
              
              {selectedTopic && (
                <div className="mt-6 p-4 bg-blue-50 rounded-lg flex items-center justify-between">
                  <div>
                    <p className="text-sm text-blue-600">Selected: <strong>{effectiveText(selectedTopic, 'title')}</strong></p>
                    <p className="text-xs text-blue-500">Click Lessons tab to manage lessons</p>
                  </div>
                  <Button onClick={() => setActiveTab('subtopics')}>
                    Next: Lessons <ChevronRight className="w-4 h-4 ml-1" />
                  </Button>
                </div>
              )}
            </div>
          </TabsContent>
          
          {/* Step 2: Subtopics */}
          <TabsContent value="subtopics" className="space-y-4">
            <div className="bg-white rounded-xl border shadow-sm p-6">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-lg font-semibold text-gray-800">Step 2: Manage Lessons</h2>
                  <p className="text-sm text-gray-500">
                    {selectedTopic ? `Drag and drop to reorder subtopics under ${effectiveText(selectedTopic, 'title')}` : 'Select a topic first'}
                  </p>
                </div>
                <Button 
                  onClick={() => { setEditingItem(null); setSubtopicForm({ title: '', description: '', thumbnail: '', min_grade: 0, max_grade: 5, curricula: ['financial_literacy'], curriculum_overrides: {} }); setShowSubtopicDialog(true); }}
                  disabled={!selectedTopic}
                >
                  <Plus className="w-4 h-4 mr-2" /> Add Lesson
                </Button>
              </div>
              
              {!selectedTopic ? (
                <div className="text-center py-12">
                  <FolderOpen className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p className="text-gray-500 mb-4">Please select a topic first</p>
                  <Button variant="outline" onClick={() => setActiveTab('topics')}>
                    <ChevronLeft className="w-4 h-4 mr-1" /> Go to Chapters
                  </Button>
                </div>
              ) : selectedTopicSubtopics.filter(matchesGradeFilter).length === 0 ? (
                <div className="text-center py-12 text-gray-500">
                  <Layers className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p>{gradeFilter === 'all' ? 'No subtopics yet. Create subtopics to organize your content!' : `No subtopics found for ${gradeFilterOptions.find(o => o.value === gradeFilter)?.label || 'selected grade'}.`}</p>
                </div>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleSubtopicDragEnd}
                >
                  <SortableContext
                    items={[...selectedTopicSubtopics].filter(matchesGradeFilter).sort((a, b) => effectiveOrder(a) - effectiveOrder(b)).map(s => s.topic_id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-3">
                      {[...selectedTopicSubtopics].filter(matchesGradeFilter).sort((a, b) => effectiveOrder(a) - effectiveOrder(b)).map((subtopic) => (
                        <SortableSubtopicItem
                          key={subtopic.topic_id}
                          subtopic={subtopic}
                          isSelected={selectedSubtopic?.topic_id === subtopic.topic_id}
                          onSelect={() => setSelectedSubtopic(subtopic)}
                          onEdit={() => openEditSubtopic(subtopic)}
                          onDelete={() => deleteTopic(subtopic.topic_id, true)}
                          onMove={() => openMoveSubtopic(subtopic)}
                          contentCount={filteredContent.filter(c => effectiveContentParent(c) === subtopic.topic_id).length}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              )}
              
              {selectedSubtopic && (
                <div className="mt-6 p-4 bg-green-50 rounded-lg flex items-center justify-between">
                  <div>
                    <p className="text-sm text-green-600">Selected: <strong>{effectiveText(selectedSubtopic, 'title')}</strong></p>
                    <p className="text-xs text-green-500">Click Chapter Plan tab to manage content order</p>
                  </div>
                  <Button onClick={() => setActiveTab('lesson-plan')} className="bg-green-600 hover:bg-green-700">
                    Next: Chapter Plan <ChevronRight className="w-4 h-4 ml-1" />
                  </Button>
                </div>
              )}
            </div>
          </TabsContent>
          
          {/* Step 3: Chapter Plan */}
          <TabsContent value="lesson-plan" className="space-y-4">
            <div className="bg-white rounded-xl border shadow-sm p-6">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-lg font-semibold text-gray-800">Step 3: Chapter Plan</h2>
                  <p className="text-sm text-gray-500">
                    {selectedSubtopic 
                      ? `Order content for "${effectiveText(selectedSubtopic, 'title')}"` 
                      : 'Select a subtopic to manage its lesson plan'}
                  </p>
                </div>
                {selectedSubtopic && (
                  <Button onClick={() => setActiveTab('content')}>
                    <Plus className="w-4 h-4 mr-2" /> Add Content
                  </Button>
                )}
              </div>
              
              {!selectedSubtopic ? (
                <div className="text-center py-12">
                  <ListOrdered className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p className="text-gray-500 mb-4">Please select a subtopic first</p>
                  <Button variant="outline" onClick={() => setActiveTab('subtopics')}>
                    <ChevronLeft className="w-4 h-4 mr-1" /> Go to Lessons
                  </Button>
                </div>
              ) : subtopicContent.length === 0 ? (
                <div className="text-center py-12 text-gray-500">
                  <FileText className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p className="mb-4">No content yet. Add your first content item!</p>
                  <Button onClick={() => setActiveTab('content')}>
                    <Plus className="w-4 h-4 mr-2" /> Add Content
                  </Button>
                </div>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleContentDragEnd}
                >
                  <SortableContext
                    items={subtopicContent.map(c => c.content_id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-3">
                      {/* Bulk-select bar */}
                      <div className="flex items-center gap-3 pb-2 border-b border-gray-100">
                        <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={selectedContentIds.size === subtopicContent.length && subtopicContent.length > 0}
                            ref={el => { if (el) el.indeterminate = selectedContentIds.size > 0 && selectedContentIds.size < subtopicContent.length; }}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedContentIds(new Set(subtopicContent.map(c => c.content_id)));
                              else setSelectedContentIds(new Set());
                            }}
                            className="w-4 h-4 rounded border-gray-300 text-blue-600 cursor-pointer"
                            data-testid="content-select-all"
                          />
                          Select all ({subtopicContent.length})
                        </label>
                        {selectedContentIds.size > 0 && (
                          <Button
                            size="sm"
                            className="ml-auto bg-blue-600 hover:bg-blue-700 text-white gap-1"
                            onClick={() => { setBulkMoveTargetId(''); setShowBulkMoveDialog(true); }}
                            data-testid="bulk-move-btn"
                          >
                            <MoveRight className="w-4 h-4" />
                            Move {selectedContentIds.size} item{selectedContentIds.size > 1 ? 's' : ''}
                          </Button>
                        )}
                      </div>
                      <p className="text-sm text-gray-500">
                        {gradeFilter === 'all'
                          ? 'Drag and drop to reorder content. Students will see content in this order.'
                          : `Reordering for ${gradeFilterOptions.find(o => o.value === gradeFilter)?.label} only — same content can have a different position per grade.`}
                      </p>
                      {subtopicContent.map((content) => {
                        const typeConfig = getContentTypeConfig(content.content_type);
                        return (
                          <SortableContentItem
                            key={content.content_id}
                            content={content}
                            typeConfig={typeConfig}
                            onEdit={() => openEditContent(content)}
                            onDelete={() => deleteContent(content.content_id)}
                            onMove={() => openMoveContent(content)}
                            onDuplicate={() => duplicateContent(content.content_id)}
                            onTogglePublish={() => togglePublish(content.content_id)}
                            onToggleMandatory={() => toggleMandatory(content.content_id)}
                            isSelected={selectedContentIds.has(content.content_id)}
                            onToggleSelect={(e) => {
                              e.stopPropagation();
                              setSelectedContentIds(prev => {
                                const next = new Set(prev);
                                next.has(content.content_id) ? next.delete(content.content_id) : next.add(content.content_id);
                                return next;
                              });
                            }}
                          />
                        );
                      })}
                    </div>
                  </SortableContext>
                </DndContext>
              )}
            </div>
          </TabsContent>
          
          {/* Step 4: Add Content */}
          <TabsContent value="content" className="space-y-4">
            <div className="bg-white rounded-xl border shadow-sm p-6">
              <div className="mb-6">
                <h2 className="text-lg font-semibold text-gray-800">Step 4: Add Content</h2>
                <p className="text-sm text-gray-500">Upload content to the selected subtopic</p>
              </div>
              
              {!selectedSubtopic ? (
                <div className="text-center py-12">
                  <FileText className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p className="text-gray-500 mb-4">Please select a subtopic first</p>
                  <Button variant="outline" onClick={() => setActiveTab('subtopics')}>
                    <ChevronLeft className="w-4 h-4 mr-1" /> Go to Lessons
                  </Button>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Current Selection */}
                  <div className="p-4 bg-gray-50 rounded-lg">
                    <p className="text-sm text-gray-600">
                      Adding content to: <strong>{effectiveText(selectedTopic, 'title')}</strong> → <strong>{effectiveText(selectedSubtopic, 'title')}</strong>
                    </p>
                  </div>
                  
                  {/* Content Type Selection */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-3">Select Content Type</label>
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                      {CONTENT_TYPES.map((type) => {
                        const Icon = type.icon;
                        return (
                          <button
                            key={type.value}
                            onClick={() => { 
                              setContentForm(prev => ({ ...prev, content_type: type.value, content_data: {}, visible_to: defaultVisibilityFor(type.value) }));
                              setEditingItem(null);
                              setShowContentDialog(true);
                            }}
                            className="p-4 border rounded-xl hover:border-blue-500 hover:bg-blue-50 transition-all text-center"
                          >
                            <div className={`w-12 h-12 rounded-lg mx-auto mb-2 flex items-center justify-center ${type.color}`}>
                              <Icon className="w-6 h-6" />
                            </div>
                            <p className="font-medium text-gray-800">{type.label}</p>
                            <p className="text-xs text-gray-500">{type.description}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>
      
      {/* Topic Dialog */}
      <Dialog open={showTopicDialog} onOpenChange={setShowTopicDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingItem ? 'Edit Chapter' : 'New Chapter'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            {editingItem && gradeFilter !== 'all' && (
              <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-800 flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">Editing for {gradeFilterOptions.find(o => o.value === gradeFilter)?.label} only</p>
                  <p className="text-xs mt-1">Title, description and thumbnail will be saved as a per-grade override. Grade range (min/max) always saves globally for every grade.</p>
                </div>
                {getCurrentGradeOverride(editingItem) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => clearGradeOverride(editingItem.topic_id)}
                  >
                    Reset to global
                  </Button>
                )}
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
              <Input data-testid="topic-title-input" value={topicForm.title} onChange={e => setTopicForm(p => ({ ...p, title: e.target.value }))} placeholder="e.g., Money Basics" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
              <Textarea value={topicForm.description} onChange={e => setTopicForm(p => ({ ...p, description: e.target.value }))} placeholder="Brief description" rows={2} />
            </div>
            <ThumbnailUpload 
              value={topicForm.thumbnail} 
              onChange={(e) => e.target.files[0] && uploadThumbnail(e.target.files[0], setTopicForm)}
              dimensions={THUMBNAIL_DIMENSIONS.topic}
              inputRef={thumbnailRef}
            />
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Min Grade</label>
                <Select value={String(topicForm.min_grade)} onValueChange={v => setTopicForm(p => ({ ...p, min_grade: parseInt(v) }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{GRADE_OPTIONS.map(g => <SelectItem key={g.value} value={String(g.value)}>{g.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Max Grade</label>
                <Select value={String(topicForm.max_grade)} onValueChange={v => setTopicForm(p => ({ ...p, max_grade: parseInt(v) }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{GRADE_OPTIONS.map(g => <SelectItem key={g.value} value={String(g.value)}>{g.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <CurriculaSelector value={topicForm.curricula} onChange={v => handleCurriculaChange(v, setTopicForm)} />
            <CurriculumOverridesPanel
              curricula={topicForm.curricula}
              overrides={topicForm.curriculum_overrides}
              onChange={ov => setTopicForm(p => ({ ...p, curriculum_overrides: ov }))}
              ownMinGrade={topicForm.min_grade}
              ownMaxGrade={topicForm.max_grade}
              pickerLevel="none"
              topics={topics}
            />
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => setShowTopicDialog(false)}>Cancel</Button>
              <Button onClick={saveTopic} disabled={!topicForm.title} data-testid="save-topic-button">{editingItem ? 'Update' : 'Create'}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      
      {/* Subtopic Dialog */}
      <Dialog open={showSubtopicDialog} onOpenChange={setShowSubtopicDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingItem ? 'Edit Lesson' : 'New Lesson'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div className="p-3 bg-blue-50 rounded-lg text-sm text-blue-600">
              Parent Chapter: <strong>{effectiveText(selectedTopic, 'title')}</strong>
            </div>
            {editingItem && gradeFilter !== 'all' && (
              <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-800 flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">Editing for {gradeFilterOptions.find(o => o.value === gradeFilter)?.label} only</p>
                  <p className="text-xs mt-1">Title, description and thumbnail will be saved as a per-grade override. Grade range (min/max) always saves globally for every grade.</p>
                </div>
                {getCurrentGradeOverride(editingItem) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => clearGradeOverride(editingItem.topic_id)}
                  >
                    Reset to global
                  </Button>
                )}
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
              <Input data-testid="subtopic-title-input" value={subtopicForm.title} onChange={e => setSubtopicForm(p => ({ ...p, title: e.target.value }))} placeholder="e.g., What is Money?" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
              <Textarea value={subtopicForm.description} onChange={e => setSubtopicForm(p => ({ ...p, description: e.target.value }))} placeholder="Brief description" rows={2} />
            </div>
            <ThumbnailUpload 
              value={subtopicForm.thumbnail} 
              onChange={(e) => e.target.files[0] && uploadThumbnail(e.target.files[0], setSubtopicForm)}
              dimensions={THUMBNAIL_DIMENSIONS.subtopic}
              inputRef={thumbnailRef}
            />
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Min Grade</label>
                <Select value={String(subtopicForm.min_grade)} onValueChange={v => setSubtopicForm(p => ({ ...p, min_grade: parseInt(v) }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{GRADE_OPTIONS.map(g => <SelectItem key={g.value} value={String(g.value)}>{g.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Max Grade</label>
                <Select value={String(subtopicForm.max_grade)} onValueChange={v => setSubtopicForm(p => ({ ...p, max_grade: parseInt(v) }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{GRADE_OPTIONS.map(g => <SelectItem key={g.value} value={String(g.value)}>{g.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <CurriculaSelector value={subtopicForm.curricula} onChange={v => handleCurriculaChange(v, setSubtopicForm)} />
            <CurriculumOverridesPanel
              curricula={subtopicForm.curricula}
              overrides={subtopicForm.curriculum_overrides}
              onChange={ov => setSubtopicForm(p => ({ ...p, curriculum_overrides: ov }))}
              ownMinGrade={subtopicForm.min_grade}
              ownMaxGrade={subtopicForm.max_grade}
              pickerLevel="topic"
              topics={topics}
            />
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => setShowSubtopicDialog(false)}>Cancel</Button>
              <Button onClick={saveSubtopic} disabled={!subtopicForm.title} data-testid="save-subtopic-button">{editingItem ? 'Update' : 'Create'}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      
      {/* Content Dialog */}
      <Dialog open={showContentDialog} onOpenChange={setShowContentDialog}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingItem ? 'Edit Content' : `Add ${getContentTypeConfig(contentForm.content_type).label}`}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            {/* Location Info */}
            <div className="p-3 bg-gray-50 rounded-lg text-sm">
              <p className="text-gray-600">Location: <strong>{selectedTopic?.title}</strong> → <strong>{selectedSubtopic?.title}</strong></p>
            </div>

            {/* Content Type Selector (editable for both new and edit) */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Content Type</label>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {CONTENT_TYPES.map((type) => {
                  const Icon = type.icon;
                  const isActive = contentForm.content_type === type.value;
                  return (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => setContentForm(prev => ({ ...prev, content_type: type.value, ...(DEFAULT_VISIBILITY[type.value] ? { visible_to: DEFAULT_VISIBILITY[type.value] } : {}) }))}
                      className={`flex items-center gap-2 p-2 border rounded-lg text-left transition-all ${
                        isActive ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-200' : 'border-gray-200 hover:border-gray-300'
                      }`}
                      data-testid={`content-type-pick-${type.value}`}
                    >
                      <div className={`w-8 h-8 rounded-md flex items-center justify-center ${type.color}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-800 truncate">{type.label}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-gray-500 mt-1">You can switch the type at any time — content files and metadata stay intact.</p>
            </div>
            
            {/* Basic Info */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
              <Input data-testid="content-title-input" value={contentForm.title} onChange={e => setContentForm(p => ({ ...p, title: e.target.value }))} placeholder="Content title" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
              <Textarea value={contentForm.description} onChange={e => setContentForm(p => ({ ...p, description: e.target.value }))} placeholder="Brief description" rows={2} />
            </div>
            
            {/* Thumbnail */}
            <ThumbnailUpload 
              value={contentForm.thumbnail} 
              onChange={(e) => e.target.files[0] && uploadThumbnail(e.target.files[0], setContentForm)}
              dimensions={THUMBNAIL_DIMENSIONS.content}
              inputRef={thumbnailRef}
            />
            
            {/* Content Files - PDF and HTML options for all types */}
            <div className="p-4 bg-gray-50 rounded-lg space-y-4">
              <h4 className="font-medium text-gray-800">Content Files</h4>
              <p className="text-sm text-gray-500">Upload PDF, HTML file, or HTML ZIP. At least one is recommended.</p>
              
              {/* PDF Upload */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">📄 PDF File</label>
                <div className="flex items-center gap-3">
                  {contentForm.content_data.pdf_url && (
                    <>
                      <a href={getAssetUrl(contentForm.content_data.pdf_url)} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-600 underline flex items-center gap-1">
                        <Eye className="w-4 h-4" /> View PDF
                      </a>
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="text-red-500 hover:text-red-600 hover:bg-red-50 p-1 h-auto"
                        onClick={() => setContentForm(p => ({ ...p, content_data: { ...p.content_data, pdf_url: null } }))}
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </>
                  )}
                  <input type="file" ref={pdfRef} className="hidden" accept="application/pdf" onChange={(e) => e.target.files[0] && uploadPdf(e.target.files[0])} />
                  <Button variant="outline" size="sm" onClick={() => pdfRef.current?.click()}>
                    <Upload className="w-4 h-4 mr-2" /> {contentForm.content_data.pdf_url ? 'Replace' : 'Upload'} PDF
                  </Button>
                </div>
              </div>
              
              {/* HTML File Upload (standalone) */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">🌐 HTML File (standalone)</label>
                <div className="flex items-center gap-3">
                  {contentForm.content_data.html_url && (
                    <>
                      <a href={getAssetUrl(contentForm.content_data.html_url)} target="_blank" rel="noopener noreferrer" className="text-sm text-green-600 underline flex items-center gap-1">
                        <Eye className="w-4 h-4" /> Preview HTML
                      </a>
                      {contentForm.content_data.html_folder ? (
                        <a href={`${API}/download/activity/${contentForm.content_data.html_folder}`} className="text-sm text-blue-600 underline flex items-center gap-1">
                          <Download className="w-4 h-4" /> Download
                        </a>
                      ) : (
                        <a href={getAssetUrl(contentForm.content_data.html_url)} download className="text-sm text-blue-600 underline flex items-center gap-1">
                          <Download className="w-4 h-4" /> Download
                        </a>
                      )}
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="text-red-500 hover:text-red-600 hover:bg-red-50 p-1 h-auto"
                        onClick={() => setContentForm(p => ({ ...p, content_data: { ...p.content_data, html_url: null, html_folder: null } }))}
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </>
                  )}
                  <input type="file" className="hidden" id="html-file-upload" accept=".html,.htm" onChange={(e) => e.target.files[0] && uploadHtmlFile(e.target.files[0])} />
                  <Button variant="outline" size="sm" onClick={() => document.getElementById('html-file-upload')?.click()}>
                    <Upload className="w-4 h-4 mr-2" /> {contentForm.content_data.html_url ? 'Replace' : 'Upload'} HTML
                  </Button>
                </div>
                <p className="text-xs text-gray-500 mt-1">Simple HTML file without external dependencies</p>
              </div>
              
              {/* HTML ZIP Upload */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">📦 HTML ZIP (with assets)</label>
                <div className="flex items-center gap-3">
                  {contentForm.content_data.html_folder && (
                    <>
                      <span className="text-sm text-purple-600 flex items-center gap-1">
                        <Eye className="w-4 h-4" /> ZIP uploaded
                      </span>
                      <a href={`${API}/download/activity/${contentForm.content_data.html_folder}`} className="text-sm text-blue-600 underline flex items-center gap-1">
                        <Download className="w-4 h-4" /> Download ZIP
                      </a>
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="text-red-500 hover:text-red-600 hover:bg-red-50 p-1 h-auto"
                        onClick={() => setContentForm(p => ({ ...p, content_data: { ...p.content_data, html_url: null, html_folder: null } }))}
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    </>
                  )}
                  <input type="file" ref={activityRef} className="hidden" accept=".zip" onChange={(e) => e.target.files[0] && uploadActivity(e.target.files[0])} />
                  <Button variant="outline" size="sm" onClick={() => activityRef.current?.click()}>
                    <Upload className="w-4 h-4 mr-2" /> {contentForm.content_data.html_folder ? 'Replace' : 'Upload'} ZIP
                  </Button>
                </div>
                <p className="text-xs text-gray-500 mt-1">ZIP containing HTML file and all assets (images, CSS, JS)</p>
              </div>
              
              {/* Video Upload & URL - only show for video type */}
              {contentForm.content_type === 'video' && (
                <div className="space-y-3">
                  <label className="block text-sm font-medium text-gray-700">🎬 Video Content</label>
                  
                  {/* Video File Upload */}
                  <div className="flex items-center gap-3">
                    {contentForm.content_data.video_url && contentForm.content_data.video_url.startsWith('/api/uploads') && (
                      <>
                        <a href={getAssetUrl(contentForm.content_data.video_url)} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-600 underline flex items-center gap-1">
                          <Eye className="w-4 h-4" /> View Video
                        </a>
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="text-red-500 hover:text-red-600 hover:bg-red-50 p-1 h-auto"
                          onClick={() => setContentForm(p => ({ ...p, content_data: { ...p.content_data, video_url: null } }))}
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </>
                    )}
                    <input type="file" className="hidden" id="video-file-upload" accept=".mp4,.webm,.mov" onChange={(e) => e.target.files[0] && uploadVideo(e.target.files[0])} />
                    <Button variant="outline" size="sm" onClick={() => document.getElementById('video-file-upload')?.click()}>
                      <Upload className="w-4 h-4 mr-2" /> {contentForm.content_data.video_url?.startsWith('/api/uploads') ? 'Replace' : 'Upload'} MP4
                    </Button>
                  </div>
                  <p className="text-xs text-gray-500">Supports MP4, WebM, MOV formats</p>
                  
                  {/* Or Video URL */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-400">— OR —</span>
                  </div>
                  <Input 
                    value={contentForm.content_data.video_url?.startsWith('/api/uploads') ? '' : (contentForm.content_data.video_url || '')} 
                    onChange={e => setContentForm(p => ({ ...p, content_data: { ...p.content_data, video_url: e.target.value } }))}
                    placeholder="YouTube or external video URL"
                  />
                  <p className="text-xs text-gray-500">Paste a YouTube or other video URL</p>
                </div>
              )}
              
              {/* External URL - for books */}
              {contentForm.content_type === 'book' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">External Book URL</label>
                  <Input 
                    value={contentForm.content_data.content_url || ''} 
                    onChange={e => setContentForm(p => ({ ...p, content_data: { ...p.content_data, content_url: e.target.value } }))}
                    placeholder="https://..."
                  />
                </div>
              )}
              
              {/* Instructions */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Instructions (optional)</label>
                <Textarea 
                  value={contentForm.content_data.instructions || ''} 
                  onChange={e => setContentForm(p => ({ ...p, content_data: { ...p.content_data, instructions: e.target.value } }))}
                  placeholder="Instructions for students"
                  rows={2}
                />
              </div>
            </div>
            
            {/* Grade & Rewards */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Min Grade</label>
                <Select value={String(contentForm.min_grade)} onValueChange={v => setContentForm(p => ({ ...p, min_grade: parseInt(v) }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{GRADE_OPTIONS.map(g => <SelectItem key={g.value} value={String(g.value)}>{g.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Max Grade</label>
                <Select value={String(contentForm.max_grade)} onValueChange={v => setContentForm(p => ({ ...p, max_grade: parseInt(v) }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{GRADE_OPTIONS.map(g => <SelectItem key={g.value} value={String(g.value)}>{g.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            
            {/* Reward - Only show if content is visible to children */}
            {contentForm.visible_to?.includes('child') && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Reward (XP)</label>
                <Input type="number" value={contentForm.reward_coins} onChange={e => setContentForm(p => ({ ...p, reward_coins: parseInt(e.target.value) || 0 }))} />
                <p className="text-xs text-gray-500 mt-1">Children earn this when completing the content</p>
              </div>
            )}
            
            {/* Publish Toggle */}
            <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
              <div>
                <p className="font-medium text-gray-800">Publish Status</p>
                <p className="text-sm text-gray-500">Make this content visible to students</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={contentForm.is_published ? 'text-green-600 font-medium' : 'text-gray-500'}>
                  {contentForm.is_published ? 'Live' : 'Draft'}
                </span>
                <Switch checked={contentForm.is_published} onCheckedChange={v => setContentForm(p => ({ ...p, is_published: v }))} />
              </div>
            </div>

            {/* Mandatory / Optional Toggle.
                When ON (default) the child must complete this item before the
                next one unlocks. When OFF, completing it is optional and the
                next item auto-unlocks. */}
            <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
              <div>
                <p className="font-medium text-gray-800">Completion Requirement</p>
                <p className="text-sm text-gray-500">
                  {contentForm.is_mandatory
                    ? 'Mandatory — kids must finish this before the next item unlocks.'
                    : 'Optional — the next item unlocks even if kids skip this one.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={contentForm.is_mandatory ? 'text-blue-600 font-medium' : 'text-amber-600 font-medium'}>
                  {contentForm.is_mandatory ? 'Mandatory' : 'Optional'}
                </span>
                <Switch
                  checked={contentForm.is_mandatory}
                  onCheckedChange={v => setContentForm(p => ({ ...p, is_mandatory: v }))}
                  data-testid="content-mandatory-toggle"
                />
              </div>
            </div>
            
            {/* Visible To - Multi-select */}
            <div className="space-y-2">
              <label className="block text-sm font-medium text-gray-700">Visible To (User Roles)</label>
              <p className="text-xs text-gray-500 mb-2">Select which user types can see this content</p>
              <div className="flex flex-wrap gap-3">
                {['child', 'parent', 'teacher'].map((role) => {
                  const style = ROLE_STYLES[role];
                  const checked = contentForm.visible_to?.includes(role) || false;
                  return (
                    <label
                      key={role}
                      className={`flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-full border transition-colors ${checked ? style.chip : 'border-gray-200 bg-white text-gray-600'}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setContentForm(p => ({ ...p, visible_to: [...(p.visible_to || []), role] }));
                          } else {
                            setContentForm(p => ({ ...p, visible_to: (p.visible_to || []).filter(r => r !== role) }));
                          }
                        }}
                        className={`w-4 h-4 bg-gray-100 border-gray-300 rounded focus:ring-2 ${style.checkbox}`}
                        data-testid={`visible-to-checkbox-${role}`}
                      />
                      <span className={`w-2 h-2 rounded-full ${style.dot}`}></span>
                      <span className="text-sm font-medium">{style.label}</span>
                    </label>
                  );
                })}
              </div>
              {contentForm.visible_to?.length === 0 && (
                <p className="text-xs text-orange-500 mt-1">Warning: No roles selected. Content will not be visible to anyone.</p>
              )}
            </div>

            <CurriculaSelector value={contentForm.curricula} onChange={v => handleCurriculaChange(v, setContentForm)} />
            <CurriculumOverridesPanel
              curricula={contentForm.curricula}
              overrides={contentForm.curriculum_overrides}
              onChange={ov => setContentForm(p => ({ ...p, curriculum_overrides: ov }))}
              ownMinGrade={contentForm.min_grade}
              ownMaxGrade={contentForm.max_grade}
              pickerLevel="subtopic"
              topics={topics}
            />
            
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => setShowContentDialog(false)}>Cancel</Button>
              <Button onClick={saveContent} disabled={!contentForm.title} data-testid="save-content-button">{editingItem ? 'Update' : 'Create'}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      
      {/* Move Lesson Dialog */}
      <Dialog open={showMoveSubtopicDialog} onOpenChange={setShowMoveSubtopicDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Move Lesson</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <p className="text-sm text-gray-600">
              Move <strong>{itemToMove?.title}</strong> to a different topic:
            </p>
            {gradeFilter !== 'all' && (
              <p data-testid="move-subtopic-grade-note" className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-md px-3 py-2">
                Grade filter active: this move applies to <strong>{gradeFilterOptions.find(o => o.value === gradeFilter)?.label} only</strong>. Other grades keep the current placement.
              </p>
            )}
            <Select value={moveTargetId} onValueChange={setMoveTargetId}>
              <SelectTrigger>
                <SelectValue placeholder="Select target topic" />
              </SelectTrigger>
              <SelectContent>
                {topics.filter(t => t.topic_id !== selectedTopic?.topic_id).map(topic => (
                  <SelectItem key={topic.topic_id} value={topic.topic_id}>
                    {topic.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => setShowMoveSubtopicDialog(false)}>Cancel</Button>
              <Button onClick={moveSubtopicToTopic} disabled={!moveTargetId}>Move Lesson</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      
      {/* Move Content Dialog */}
      <Dialog open={showMoveContentDialog} onOpenChange={setShowMoveContentDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Move Content</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <p className="text-sm text-gray-600">
              Move <strong>{itemToMove?.title}</strong> to a different subtopic:
            </p>
            {gradeFilter !== 'all' && (
              <p data-testid="move-content-grade-note" className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-md px-3 py-2">
                Grade filter active: this move applies to <strong>{gradeFilterOptions.find(o => o.value === gradeFilter)?.label} only</strong>. Other grades keep the current placement.
              </p>
            )}
            <Select value={moveTargetId} onValueChange={setMoveTargetId}>
              <SelectTrigger>
                <SelectValue placeholder="Select target subtopic" />
              </SelectTrigger>
              <SelectContent>
                {getAllSubtopics().filter(s => s.topic_id !== selectedSubtopic?.topic_id).map(subtopic => (
                  <SelectItem key={subtopic.topic_id} value={subtopic.topic_id}>
                    {subtopic.parentTitle} → {subtopic.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => setShowMoveContentDialog(false)}>Cancel</Button>
              <Button onClick={moveContentToTopic} disabled={!moveTargetId}>Move Content</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Bulk Move Dialog */}
      <Dialog open={showBulkMoveDialog} onOpenChange={(open) => { setShowBulkMoveDialog(open); if (!open) setBulkMoveTargetId(''); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Move {selectedContentIds.size} item{selectedContentIds.size > 1 ? 's' : ''}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            <p className="text-sm text-gray-600">
              Move <strong>{selectedContentIds.size} selected item{selectedContentIds.size > 1 ? 's' : ''}</strong> to a different subtopic. They will be appended after any existing content there.
            </p>
            {gradeFilter !== 'all' && (
              <p className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-md px-3 py-2">
                Grade filter active: this move applies to <strong>{gradeFilterOptions.find(o => o.value === gradeFilter)?.label} only</strong>.
              </p>
            )}
            <Select value={bulkMoveTargetId} onValueChange={setBulkMoveTargetId} data-testid="bulk-move-target-select">
              <SelectTrigger>
                <SelectValue placeholder="Select destination subtopic" />
              </SelectTrigger>
              <SelectContent>
                {getAllSubtopics().filter(s => s.topic_id !== selectedSubtopic?.topic_id).map(subtopic => (
                  <SelectItem key={subtopic.topic_id} value={subtopic.topic_id}>
                    {subtopic.parentTitle} → {subtopic.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => setShowBulkMoveDialog(false)}>Cancel</Button>
              <Button
                onClick={bulkMoveContent}
                disabled={!bulkMoveTargetId}
                className="bg-blue-600 hover:bg-blue-700 text-white"
                data-testid="bulk-move-confirm-btn"
              >
                <MoveRight className="w-4 h-4 mr-1" /> Move {selectedContentIds.size} item{selectedContentIds.size > 1 ? 's' : ''}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
