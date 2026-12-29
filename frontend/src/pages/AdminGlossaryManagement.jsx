import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API, getAssetUrl } from '@/App';
import { uploadFile } from '@/utils/chunkedUpload';
import { toast } from 'sonner';
import { 
  BookOpen, ChevronLeft, Plus, Search, Edit2, Trash2, 
  Save, X, Upload, Filter, GraduationCap
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Switch } from "@/components/ui/switch";
import { useAdminBackgroundSync } from '@/hooks/useAdminBackgroundSync';

const CATEGORIES = [
  { value: 'general', label: 'General' },
  { value: 'saving', label: 'Saving' },
  { value: 'spending', label: 'Spending' },
  { value: 'sharing', label: 'Sharing' },
  { value: 'earning', label: 'Earning' },
  { value: 'investing', label: 'Investing' },
  { value: 'banking', label: 'Banking' },
];

const gradeLabels = ['Kindergarten', '1st Grade', '2nd Grade', '3rd Grade', '4th Grade', '5th Grade', '6th Grade', '7th Grade', '8th Grade', '9th Grade', '10th Grade', '11th Grade', '12th Grade'];

// Grades that support per-grade overrides in the admin UI.
// (User-facing grades are K/1/2, matching the platform config.)
const OVERRIDE_GRADES = [
  { key: '0', label: 'Kindergarten (K)' },
  { key: '1', label: '1st Grade' },
  { key: '2', label: '2nd Grade' },
];

// Blank override slot template.
const EMPTY_OVERRIDE = {
  meaning: '',
  description: '',
  examples: [''],
  image_url: '',
};

export default function AdminGlossaryManagement({ user }) {
  const navigate = useNavigate();
  const [words, setWords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [categories, setCategories] = useState([]);
  const [total, setTotal] = useState(0);
  
  // Dialog states
  const [showAddWord, setShowAddWord] = useState(false);
  const [editingWord, setEditingWord] = useState(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null);
  
  // Form state
  const [form, setForm] = useState({
    term: '',
    meaning: '',
    description: '',
    examples: [''],
    image_url: '',
    video_url: '',
    media_type: 'image',
    category: 'general',
    min_grade: 0,
    max_grade: 5,
    is_published: true,
    grade_overrides: {}, // { "0": {meaning, description, examples[], image_url}, "1": {...}, ... }
  });
  
  useEffect(() => {
    if (user?.role !== 'admin') {
      toast.error('Admin access required');
      navigate('/admin');
      return;
    }
    fetchWords();
  }, [user, navigate, searchQuery, categoryFilter]);
  
  const fetchWords = async (silent = false) => {
    try {
      let url = `${API}/admin/glossary/words?limit=0`;
      if (searchQuery) url += `&search=${encodeURIComponent(searchQuery)}`;
      if (categoryFilter && categoryFilter !== 'all') url += `&category=${categoryFilter}`;
      
      const res = await axios.get(url);
      setWords(res.data.words || []);
      setTotal(res.data.total || 0);
      setCategories(res.data.categories || []);
    } catch (error) {
      if (!silent) toast.error('Failed to load glossary words');
    } finally {
      if (!silent) setLoading(false);
    }
  };
  
  useAdminBackgroundSync(fetchWords, { enabled: user?.role === 'admin' });
  
  const resetForm = () => {
    setForm({
      term: '',
      meaning: '',
      description: '',
      examples: [''],
      image_url: '',
      video_url: '',
      media_type: 'image',
      category: 'general',
      min_grade: 0,
      max_grade: 5,
      is_published: true,
      grade_overrides: {},
    });
  };
  
  const openEdit = (word) => {
    setEditingWord(word);
    // Normalize existing overrides so every editable grade has a slot
    const existingOverrides = word.grade_overrides || {};
    const normalizedOverrides = {};
    OVERRIDE_GRADES.forEach(({ key }) => {
      const src = existingOverrides[key] || {};
      normalizedOverrides[key] = {
        meaning: src.meaning || '',
        description: src.description || '',
        examples: src.examples?.length > 0 ? src.examples : [''],
        image_url: src.image_url || '',
      };
    });
    setForm({
      term: word.term || '',
      meaning: word.meaning || '',
      description: word.description || '',
      examples: word.examples?.length > 0 ? word.examples : [''],
      image_url: word.image_url || '',
      video_url: word.video_url || '',
      media_type: word.media_type || (word.video_url ? 'video' : 'image'),
      category: word.category || 'general',
      min_grade: word.min_grade ?? 0,
      max_grade: word.max_grade ?? 5,
      is_published: word.is_published !== false,
      grade_overrides: normalizedOverrides,
    });
    setShowAddWord(true);
  };
  
  const handleSubmit = async () => {
    if (!form.term.trim()) {
      toast.error('Term is required');
      return;
    }
    if (!form.meaning.trim()) {
      toast.error('Meaning is required');
      return;
    }
    
    try {
      // Sanitize per-grade overrides: only keep grades that have at least one
      // non-empty field. Empty examples arrays get filtered too.
      const sanitizedOverrides = {};
      Object.entries(form.grade_overrides || {}).forEach(([grade, ov]) => {
        if (!ov) return;
        const cleaned = {};
        if (ov.meaning?.trim()) cleaned.meaning = ov.meaning.trim();
        if (ov.description?.trim()) cleaned.description = ov.description.trim();
        if (ov.image_url) cleaned.image_url = ov.image_url;
        const examples = (ov.examples || []).map(e => (e || '').trim()).filter(Boolean);
        if (examples.length > 0) cleaned.examples = examples;
        if (Object.keys(cleaned).length > 0) sanitizedOverrides[grade] = cleaned;
      });

      const payload = {
        ...form,
        examples: form.examples.filter(e => e.trim()),
        grade_overrides: sanitizedOverrides,
      };
      
      if (editingWord) {
        await axios.put(`${API}/admin/glossary/words/${editingWord.word_id}`, payload);
        toast.success('Word updated successfully');
      } else {
        await axios.post(`${API}/admin/glossary/words`, payload);
        toast.success('Word created successfully');
      }
      
      setShowAddWord(false);
      setEditingWord(null);
      resetForm();
      fetchWords();
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to save word');
    }
  };
  
  const handleDelete = async (wordId) => {
    try {
      await axios.delete(`${API}/admin/glossary/words/${wordId}`);
      toast.success('Word deleted');
      setShowDeleteConfirm(null);
      fetchWords();
    } catch (error) {
      toast.error('Failed to delete word');
    }
  };

  const togglePublish = async (wordId) => {
    try {
      const res = await axios.post(`${API}/admin/glossary/words/${wordId}/toggle-publish`);
      toast.success(res.data.message);
      fetchWords(true);
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to toggle publish status');
    }
  };
  
  const addExample = () => {
    setForm({ ...form, examples: [...form.examples, ''] });
  };
  
  const updateExample = (index, value) => {
    const newExamples = [...form.examples];
    newExamples[index] = value;
    setForm({ ...form, examples: newExamples });
  };
  
  const removeExample = (index) => {
    if (form.examples.length > 1) {
      const newExamples = form.examples.filter((_, i) => i !== index);
      setForm({ ...form, examples: newExamples });
    }
  };
  
  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    try {
      const res = await uploadFile(file, 'glossary', '/upload/image');
      setForm({ ...form, image_url: res.url, video_url: '', media_type: 'image' });
      toast.success('Image uploaded');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to upload image');
    }
  };
  
  const handleVideoUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    try {
      toast.info('Uploading video...');
      const res = await uploadFile(file, 'video', '/upload/glossary-video', (progress) => {
        toast.loading(`Uploading video... ${progress}%`, { id: 'glossary-video-upload' });
      });
      setForm({ ...form, video_url: res.url, image_url: '', media_type: 'video' });
      toast.success('Video uploaded', { id: 'glossary-video-upload' });
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to upload video', { id: 'glossary-video-upload' });
    }
  };

  // --- Per-grade override helpers -------------------------------------------
  const getOverride = (gradeKey) =>
    form.grade_overrides?.[gradeKey] || { ...EMPTY_OVERRIDE, examples: [''] };

  const updateOverrideField = (gradeKey, field, value) => {
    setForm(prev => ({
      ...prev,
      grade_overrides: {
        ...(prev.grade_overrides || {}),
        [gradeKey]: {
          ...(prev.grade_overrides?.[gradeKey] || { ...EMPTY_OVERRIDE, examples: [''] }),
          [field]: value,
        },
      },
    }));
  };

  const updateOverrideExample = (gradeKey, idx, value) => {
    const current = getOverride(gradeKey);
    const nextExamples = [...(current.examples || [''])];
    nextExamples[idx] = value;
    updateOverrideField(gradeKey, 'examples', nextExamples);
  };

  const addOverrideExample = (gradeKey) => {
    const current = getOverride(gradeKey);
    updateOverrideField(gradeKey, 'examples', [...(current.examples || []), '']);
  };

  const removeOverrideExample = (gradeKey, idx) => {
    const current = getOverride(gradeKey);
    if ((current.examples || []).length <= 1) return;
    updateOverrideField(
      gradeKey,
      'examples',
      current.examples.filter((_, i) => i !== idx),
    );
  };

  const uploadOverrideImage = async (gradeKey, file) => {
    if (!file) return;
    try {
      const res = await uploadFile(file, 'glossary', '/upload/image');
      updateOverrideField(gradeKey, 'image_url', res.url);
      toast.success(`Image uploaded for ${gradeKey === '0' ? 'Kindergarten' : `Grade ${gradeKey}`}`);
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to upload image');
    }
  };

  const clearOverride = (gradeKey) => {
    setForm(prev => ({
      ...prev,
      grade_overrides: {
        ...(prev.grade_overrides || {}),
        [gradeKey]: { ...EMPTY_OVERRIDE, examples: [''] },
      },
    }));
    toast.success('Grade override cleared — will fall back to global values');
  };

  const hasAnyOverride = (gradeKey) => {
    const ov = form.grade_overrides?.[gradeKey];
    if (!ov) return false;
    if (ov.meaning?.trim()) return true;
    if (ov.description?.trim()) return true;
    if (ov.image_url) return true;
    if ((ov.examples || []).some(e => (e || '').trim())) return true;
    return false;
  };
  
  if (loading) {
    return (
      <div className="min-h-screen bg-[#E0FBFC] flex items-center justify-center">
        <div className="w-16 h-16 border-4 border-[#1D3557] border-t-[#FFD23F] rounded-full animate-spin"></div>
      </div>
    );
  }
  
  return (
    <div className="min-h-screen bg-[#E0FBFC]" data-testid="admin-glossary-page">
      {/* Header */}
      <header className="bg-white border-b-4 border-[#1D3557]">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <Link to="/admin" className="p-2 rounded-xl border-3 border-[#1D3557] bg-white hover:bg-[#FFD23F]/20 transition-colors">
              <ChevronLeft className="w-6 h-6 text-[#1D3557]" />
            </Link>
            <div className="flex items-center gap-3 flex-1">
              <div className="w-12 h-12 bg-[#FFD23F] rounded-xl border-3 border-[#1D3557] flex items-center justify-center">
                <BookOpen className="w-6 h-6 text-[#1D3557]" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
                  Word Bank / Glossary
                </h1>
                <p className="text-sm text-[#3D5A80]">{total} terms in the glossary</p>
              </div>
            </div>
            <Button
              onClick={() => { resetForm(); setEditingWord(null); setShowAddWord(true); }}
              className="bg-[#06D6A0] hover:bg-[#05C090] text-white border-2 border-[#1D3557]"
              data-testid="add-word-btn"
            >
              <Plus className="w-5 h-5 mr-2" />
              Add Word
            </Button>
          </div>
        </div>
      </header>
      
      <main className="container mx-auto px-4 py-6">
        {/* Filters */}
        <div className="flex flex-col md:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#3D5A80]" />
            <Input
              placeholder="Search terms..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 border-2 border-[#1D3557]"
              data-testid="search-words-input"
            />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-48 border-2 border-[#1D3557]">
              <Filter className="w-4 h-4 mr-2" />
              <SelectValue placeholder="All Categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {CATEGORIES.map(cat => (
                <SelectItem key={cat.value} value={cat.value}>{cat.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        
        {/* Words Grid */}
        {words.length === 0 ? (
          <div className="bg-white rounded-2xl border-3 border-[#1D3557] p-12 text-center">
            <BookOpen className="w-16 h-16 mx-auto text-[#98C1D9] mb-4" />
            <h3 className="text-xl font-bold text-[#1D3557] mb-2">No Words Yet</h3>
            <p className="text-[#3D5A80] mb-4">Start building your financial literacy glossary!</p>
            <Button 
              onClick={() => { resetForm(); setShowAddWord(true); }}
              className="bg-[#06D6A0] hover:bg-[#05C090] text-white"
            >
              <Plus className="w-5 h-5 mr-2" />
              Add First Word
            </Button>
          </div>
        ) : (
          <div className="grid gap-4">
            {words.map((word) => (
              <div 
                key={word.word_id} 
                className="bg-white rounded-xl border-3 border-[#1D3557] p-4 hover:shadow-lg transition-shadow"
                data-testid={`word-card-${word.word_id}`}
              >
                <div className="flex items-start gap-4">
                  {/* Image or Letter */}
                  {word.image_url ? (
                    <img 
                      src={getAssetUrl(word.image_url)} 
                      alt={word.term}
                      className="w-16 h-16 rounded-xl border-2 border-[#1D3557] object-cover flex-shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl border-2 border-[#1D3557] bg-[#FFD23F] flex items-center justify-center flex-shrink-0">
                      <span className="text-2xl font-bold text-[#1D3557]">{word.first_letter}</span>
                    </div>
                  )}
                  
                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <h3 className="text-lg font-bold text-[#1D3557]">{word.term}</h3>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-[#3D5A80]/10 text-[#3D5A80] capitalize">
                        {word.category}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-[#06D6A0]/20 text-[#06D6A0]">
                        Grade {word.min_grade}-{word.max_grade}
                      </span>
                      {(word.is_published !== false) ? (
                        <button
                          onClick={() => togglePublish(word.word_id)}
                          className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 hover:bg-green-200 font-medium transition-colors cursor-pointer"
                          title="Click to set as Draft"
                          data-testid={`publish-badge-${word.word_id}`}
                        >
                          Live
                        </button>
                      ) : (
                        <button
                          onClick={() => togglePublish(word.word_id)}
                          className="text-xs px-2 py-0.5 rounded-full bg-gray-200 text-gray-600 hover:bg-gray-300 font-medium transition-colors cursor-pointer"
                          title="Click to set as Live"
                          data-testid={`publish-badge-${word.word_id}`}
                        >
                          Draft
                        </button>
                      )}
                    </div>
                    <p className="text-[#3D5A80] font-medium mb-1">{word.meaning}</p>
                    {word.description && (
                      <p className="text-sm text-[#3D5A80]/80 line-clamp-2">{word.description}</p>
                    )}
                    {word.examples?.length > 0 && word.examples[0] && (
                      <p className="text-sm text-[#1D3557]/70 mt-1 italic">
                        Example: "{word.examples[0]}"
                      </p>
                    )}
                  </div>
                  
                  {/* Actions */}
                  <div className="flex gap-2 flex-shrink-0">
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => openEdit(word)}
                      className="border-2 border-[#1D3557] hover:bg-[#FFD23F]/20"
                      data-testid={`edit-word-${word.word_id}`}
                    >
                      <Edit2 className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => setShowDeleteConfirm(word)}
                      className="border-2 border-red-500 text-red-500 hover:bg-red-50"
                      data-testid={`delete-word-${word.word_id}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
      
      {/* Add/Edit Word Dialog */}
      <Dialog open={showAddWord} onOpenChange={setShowAddWord}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-[#1D3557]">
              {editingWord ? 'Edit Word' : 'Add New Word'}
            </DialogTitle>
          </DialogHeader>
          
          <div className="space-y-4 mt-4">
            {/* Term */}
            <div>
              <label className="block text-sm font-medium text-[#1D3557] mb-1">Term *</label>
              <Input
                value={form.term}
                onChange={(e) => setForm({ ...form, term: e.target.value })}
                placeholder="e.g., Budget"
                className="border-2 border-[#1D3557]"
                data-testid="word-term-input"
              />
            </div>
            
            {/* Meaning */}
            <div>
              <label className="block text-sm font-medium text-[#1D3557] mb-1">Meaning *</label>
              <Textarea
                value={form.meaning}
                onChange={(e) => setForm({ ...form, meaning: e.target.value })}
                placeholder="A short, child-friendly definition..."
                className="border-2 border-[#1D3557]"
                rows={2}
                data-testid="word-meaning-input"
              />
            </div>
            
            {/* Description */}
            <div>
              <label className="block text-sm font-medium text-[#1D3557] mb-1">Description (Optional)</label>
              <Textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="A longer explanation for teachers/parents..."
                className="border-2 border-[#1D3557]"
                rows={3}
              />
            </div>
            
            {/* Examples */}
            <div>
              <label className="block text-sm font-medium text-[#1D3557] mb-1">Examples</label>
              {form.examples.map((example, index) => (
                <div key={index} className="flex gap-2 mb-2">
                  <Input
                    value={example}
                    onChange={(e) => updateExample(index, e.target.value)}
                    placeholder={`Example ${index + 1}...`}
                    className="border-2 border-[#1D3557]"
                  />
                  {form.examples.length > 1 && (
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => removeExample(index)}
                      className="border-2 border-red-500 text-red-500 hover:bg-red-50 flex-shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={addExample} className="mt-1">
                <Plus className="w-4 h-4 mr-1" /> Add Example
              </Button>
            </div>
            
            {/* Category & Grade Row */}
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-[#1D3557] mb-1">Category</label>
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger className="border-2 border-[#1D3557]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map(cat => (
                      <SelectItem key={cat.value} value={cat.value}>{cat.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium text-[#1D3557] mb-1">Min Grade</label>
                <Select 
                  value={form.min_grade.toString()} 
                  onValueChange={(v) => setForm({ ...form, min_grade: parseInt(v) })}
                >
                  <SelectTrigger className="border-2 border-[#1D3557]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {gradeLabels.map((label, i) => (
                      <SelectItem key={i} value={i.toString()}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium text-[#1D3557] mb-1">Max Grade</label>
                <Select 
                  value={form.max_grade.toString()} 
                  onValueChange={(v) => setForm({ ...form, max_grade: parseInt(v) })}
                >
                  <SelectTrigger className="border-2 border-[#1D3557]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {gradeLabels.map((label, i) => (
                      <SelectItem key={i} value={i.toString()}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            
            {/* Media Upload - Choice between Image and Video */}
            <div>
              <label className="block text-sm font-medium text-[#1D3557] mb-2">Media (Optional)</label>
              
              {/* Media Type Toggle */}
              <div className="flex gap-2 mb-3">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, media_type: 'image' })}
                  className={`flex-1 py-2 px-4 rounded-lg border-2 font-medium text-sm transition-all ${
                    form.media_type === 'image'
                      ? 'border-[#06D6A0] bg-[#06D6A0]/10 text-[#1D3557]'
                      : 'border-[#1D3557]/30 text-[#3D5A80] hover:border-[#1D3557]/50'
                  }`}
                >
                  🖼️ Image
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, media_type: 'video' })}
                  className={`flex-1 py-2 px-4 rounded-lg border-2 font-medium text-sm transition-all ${
                    form.media_type === 'video'
                      ? 'border-[#06D6A0] bg-[#06D6A0]/10 text-[#1D3557]'
                      : 'border-[#1D3557]/30 text-[#3D5A80] hover:border-[#1D3557]/50'
                  }`}
                >
                  🎬 Video
                </button>
              </div>
              
              {/* Image Upload */}
              {form.media_type === 'image' && (
                <>
                  <p className="text-xs text-[#3D5A80] mb-2">Recommended: 800x600px, max 2MB (JPG, PNG, WebP)</p>
                  {form.image_url ? (
                    <div className="space-y-3">
                      <img 
                        src={getAssetUrl(form.image_url)} 
                        alt="Preview"
                        className="w-full max-w-sm rounded-xl border-2 border-[#1D3557] object-contain bg-gray-50"
                      />
                      <Button
                        variant="outline"
                        onClick={() => setForm({ ...form, image_url: '' })}
                        className="border-2 border-red-500 text-red-500"
                      >
                        Remove Image
                      </Button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-1 p-4 border-2 border-dashed border-[#3D5A80] rounded-xl cursor-pointer hover:bg-[#E0FBFC] transition-colors">
                      <Upload className="w-5 h-5 text-[#3D5A80]" />
                      <span className="text-[#3D5A80] text-sm">Click to upload image</span>
                      <span className="text-xs text-[#3D5A80]/60">Max 2MB - WebP recommended for smaller size</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={handleImageUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                </>
              )}
              
              {/* Video Upload */}
              {form.media_type === 'video' && (
                <>
                  <p className="text-xs text-[#3D5A80] mb-2">Max 50MB (MP4, WebM). Short explainer videos work best!</p>
                  {form.video_url ? (
                    <div className="space-y-3">
                      <video 
                        src={getAssetUrl(form.video_url)} 
                        controls
                        className="w-full max-w-sm rounded-xl border-2 border-[#1D3557]"
                      />
                      <Button
                        variant="outline"
                        onClick={() => setForm({ ...form, video_url: '' })}
                        className="border-2 border-red-500 text-red-500"
                      >
                        Remove Video
                      </Button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-1 p-4 border-2 border-dashed border-[#3D5A80] rounded-xl cursor-pointer hover:bg-[#E0FBFC] transition-colors">
                      <Upload className="w-5 h-5 text-[#3D5A80]" />
                      <span className="text-[#3D5A80] text-sm">Click to upload video</span>
                      <span className="text-xs text-[#3D5A80]/60">Max 50MB - MP4 or WebM</span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime"
                        onChange={handleVideoUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                </>
              )}
            </div>
            
            {/* Publish Status */}
            <div className="flex items-center justify-between p-3 bg-[#E0FBFC]/50 rounded-lg border border-[#3D5A80]/20">
              <div>
                <p className="font-medium text-[#1D3557] text-sm">Publish Status</p>
                <p className="text-xs text-[#3D5A80]">
                  {form.is_published
                    ? 'Live — visible to all users in Money Words.'
                    : 'Draft — hidden from users until you flip this to Live.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={form.is_published ? 'text-green-600 font-medium text-sm' : 'text-gray-500 text-sm'}>
                  {form.is_published ? 'Live' : 'Draft'}
                </span>
                <Switch
                  checked={!!form.is_published}
                  onCheckedChange={(v) => setForm({ ...form, is_published: v })}
                  data-testid="word-publish-toggle"
                />
              </div>
            </div>
            
            {/* Per-grade overrides -------------------------------------- */}
            <div className="pt-4 border-t border-[#1D3557]/10">
              <div className="flex items-center gap-2 mb-2">
                <GraduationCap className="w-5 h-5 text-[#3D5A80]" />
                <h3 className="text-sm font-semibold text-[#1D3557]">
                  Grade-specific overrides <span className="text-[#3D5A80] font-normal">(optional)</span>
                </h3>
              </div>
              <p className="text-xs text-[#3D5A80] mb-3">
                Use a simpler explanation for younger kids and a slightly detailed one for older kids.
                Empty fields fall back to the global values above.
              </p>
              <Accordion type="multiple" className="w-full" data-testid="grade-overrides-accordion">
                {OVERRIDE_GRADES.map(({ key, label }) => {
                  const ov = getOverride(key);
                  const filled = hasAnyOverride(key);
                  return (
                    <AccordionItem key={key} value={key} className="border-b border-[#1D3557]/10">
                      <AccordionTrigger
                        className="text-sm hover:no-underline"
                        data-testid={`override-trigger-${key}`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[#1D3557]">{label}</span>
                          {filled ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#06D6A0]/20 text-[#048A6A] font-semibold">
                              Custom
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">
                              Uses global
                            </span>
                          )}
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="space-y-3 pt-2">
                        <div>
                          <label className="block text-xs font-medium text-[#1D3557] mb-1">
                            Meaning ({label})
                          </label>
                          <Textarea
                            rows={2}
                            value={ov.meaning || ''}
                            onChange={(e) => updateOverrideField(key, 'meaning', e.target.value)}
                            placeholder="Leave blank to use the global meaning"
                            data-testid={`override-meaning-${key}`}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#1D3557] mb-1">
                            Description ({label})
                          </label>
                          <Textarea
                            rows={2}
                            value={ov.description || ''}
                            onChange={(e) => updateOverrideField(key, 'description', e.target.value)}
                            placeholder="Leave blank to use the global description"
                            data-testid={`override-description-${key}`}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#1D3557] mb-1">
                            Examples ({label})
                          </label>
                          <div className="space-y-2">
                            {(ov.examples || ['']).map((ex, idx) => (
                              <div key={idx} className="flex gap-2">
                                <Input
                                  value={ex}
                                  onChange={(e) => updateOverrideExample(key, idx, e.target.value)}
                                  placeholder={`Example ${idx + 1}`}
                                  data-testid={`override-example-${key}-${idx}`}
                                />
                                {(ov.examples || []).length > 1 && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => removeOverrideExample(key, idx)}
                                    className="text-red-500 hover:bg-red-50"
                                  >
                                    <X className="w-4 h-4" />
                                  </Button>
                                )}
                              </div>
                            ))}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => addOverrideExample(key)}
                              className="border-2 border-[#3D5A80] text-[#3D5A80]"
                            >
                              <Plus className="w-3 h-3 mr-1" /> Add example
                            </Button>
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#1D3557] mb-1">
                            Image ({label})
                          </label>
                          {ov.image_url ? (
                            <div className="flex items-start gap-3">
                              <img
                                src={getAssetUrl(ov.image_url)}
                                alt=""
                                className="w-24 h-20 object-contain rounded-lg border border-[#1D3557]/30 bg-gray-50"
                              />
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => updateOverrideField(key, 'image_url', '')}
                                className="border-2 border-red-500 text-red-500"
                              >
                                Remove
                              </Button>
                            </div>
                          ) : (
                            <label className="flex flex-col items-center justify-center gap-1 p-3 border-2 border-dashed border-[#3D5A80]/50 rounded-lg cursor-pointer hover:bg-[#E0FBFC] transition-colors">
                              <Upload className="w-4 h-4 text-[#3D5A80]" />
                              <span className="text-xs text-[#3D5A80]">Upload grade-specific image</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif"
                                onChange={(e) => uploadOverrideImage(key, e.target.files?.[0])}
                                className="hidden"
                              />
                            </label>
                          )}
                        </div>
                        {filled && (
                          <div className="flex justify-end">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => clearOverride(key)}
                              className="text-red-500 hover:bg-red-50"
                              data-testid={`override-clear-${key}`}
                            >
                              <Trash2 className="w-3 h-3 mr-1" /> Clear this grade
                            </Button>
                          </div>
                        )}
                      </AccordionContent>
                    </AccordionItem>
                  );
                })}
              </Accordion>
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-3 pt-4 border-t">
              <Button
                variant="outline"
                onClick={() => { setShowAddWord(false); setEditingWord(null); resetForm(); }}
                className="border-2 border-[#1D3557]"
              >
                Cancel
              </Button>
              <Button
                onClick={handleSubmit}
                className="bg-[#06D6A0] hover:bg-[#05C090] text-white border-2 border-[#1D3557]"
                data-testid="save-word-btn"
              >
                <Save className="w-4 h-4 mr-2" />
                {editingWord ? 'Update Word' : 'Save Word'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      
      {/* Delete Confirmation Dialog */}
      <Dialog open={!!showDeleteConfirm} onOpenChange={() => setShowDeleteConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-[#1D3557]">Delete Word?</DialogTitle>
          </DialogHeader>
          <p className="text-[#3D5A80] mt-2">
            Are you sure you want to delete "<strong>{showDeleteConfirm?.term}</strong>"? This action cannot be undone.
          </p>
          <div className="flex justify-end gap-3 mt-4">
            <Button
              variant="outline"
              onClick={() => setShowDeleteConfirm(null)}
              className="border-2 border-[#1D3557]"
            >
              Cancel
            </Button>
            <Button
              onClick={() => handleDelete(showDeleteConfirm?.word_id)}
              className="bg-red-500 hover:bg-red-600 text-white"
              data-testid="confirm-delete-btn"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
