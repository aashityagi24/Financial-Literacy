import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { API, getAssetUrl } from '@/App';
import { toast } from 'sonner';
import { 
  BookOpen, ChevronLeft, ChevronRight, Trophy, FolderOpen,
  FileText, FileSpreadsheet, Gamepad2, Video, Book, Lock, CheckCircle, Lightbulb, Users, MessagesSquare
} from 'lucide-react';
import { Progress } from "@/components/ui/progress";
import { useFirstVisitAnimation } from '@/hooks/useFirstVisitAnimation';

const CONTENT_TYPE_ICONS = {
  worksheet: { icon: FileSpreadsheet, color: 'text-orange-500', bg: 'bg-orange-100' },
  activity: { icon: Gamepad2, color: 'text-purple-500', bg: 'bg-purple-100' },
  book: { icon: BookOpen, color: 'text-green-500', bg: 'bg-green-100' },
  workbook: { icon: Book, color: 'text-blue-500', bg: 'bg-blue-100' },
  know_it_sheet: { icon: Lightbulb, color: 'text-yellow-600', bg: 'bg-yellow-100' },
  video: { icon: Video, color: 'text-red-500', bg: 'bg-red-100' },
  group_project: { icon: Users, color: 'text-teal-600', bg: 'bg-teal-100' },
  discussion: { icon: MessagesSquare, color: 'text-pink-600', bg: 'bg-pink-100' },
};

const gradeLabels = ['Kindergarten', '1st Grade', '2nd Grade', '3rd Grade', '4th Grade', '5th Grade', '6th Grade', '7th Grade', '8th Grade', '9th Grade', '10th Grade', '11th Grade', '12th Grade'];

export default function LearnPage({ user }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [curricula, setCurricula] = useState([]);
  const [activeCurricula, setActiveCurricula] = useState(null);
  const [selectedCurriculum, setSelectedCurriculum] = useState(null);
  const showAnimations = useFirstVisitAnimation('learn');
  
  // Get grade filter from URL (for teacher view)
  const gradeFilter = searchParams.get('grade');
  
  useEffect(() => {
    // Load curricula meta once to decide whether to show a switcher.
    const loadCurricula = async () => {
      try {
        const res = await axios.get(`${API}/curricula`);
        setCurricula(res.data.curricula || []);
        setActiveCurricula(res.data.active || null);
      } catch (e) { /* non-fatal */ }
    };
    loadCurricula();
  }, []);
  
  useEffect(() => {
    fetchTopics();
  }, [gradeFilter, selectedCurriculum]);
  
  const fetchTopics = async () => {
    try {
      // Build API URL with grade + curriculum filters if present
      const params = [];
      if (gradeFilter !== null && gradeFilter !== undefined) params.push(`grade=${gradeFilter}`);
      if (selectedCurriculum) params.push(`curriculum=${selectedCurriculum}`);
      const url = `${API}/content/topics${params.length ? `?${params.join('&')}` : ''}`;
      const res = await axios.get(url);
      setTopics(res.data);
    } catch (error) {
      console.error('Failed to fetch topics:', error);
    } finally {
      setLoading(false);
    }
  };
  
  // Show a curriculum switcher only when the user's school has more than one.
  const showCurriculumSwitcher = Array.isArray(activeCurricula) && activeCurricula.length > 1;
  const curriculumName = (id) => (curricula.find(c => c.id === id)?.name) || id;
  
  if (loading) {
    return (
      <div className="min-h-screen bg-[#E0FBFC] flex items-center justify-center">
        <div className="w-16 h-16 border-4 border-[#1D3557] border-t-[#FFD23F] rounded-full animate-spin"></div>
      </div>
    );
  }
  
  // Calculate total content count
  const totalContent = topics.reduce((acc, topic) => {
    const topicContent = topic.content_count || 0;
    const subtopicContent = topic.subtopics?.reduce((sum, st) => sum + (st.content_count || 0), 0) || 0;
    return acc + topicContent + subtopicContent;
  }, 0);
  
  // Determine back link based on user role
  const getBackLink = () => {
    if (user?.role === 'teacher') return '/teacher-dashboard';
    if (user?.role === 'parent') return '/parent-dashboard';
    return '/dashboard';
  };
  
  // Get grade-specific subtitle for teachers
  const getSubtitle = () => {
    if (user?.role === 'teacher' && gradeFilter !== null) {
      return `Viewing ${gradeLabels[parseInt(gradeFilter)] || 'all'} content`;
    }
    if (user?.role === 'teacher') return 'Preview learning content';
    return 'Explore fun money lessons!';
  };
  
  return (
    <div className="min-h-screen bg-[#E0FBFC]" data-testid="learn-page">
      {/* Header */}
      <header className="bg-white border-b-4 border-[#1D3557]">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <Link to={getBackLink()} className="p-2 rounded-xl border-3 border-[#1D3557] bg-white hover:bg-[#FFD23F]/20 transition-colors">
              <ChevronLeft className="w-6 h-6 text-[#1D3557]" />
            </Link>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-[#FFD23F] rounded-xl border-3 border-[#1D3557] shadow-[3px_3px_0px_0px_#1D3557] flex items-center justify-center">
                <BookOpen className="w-7 h-7 text-[#1D3557]" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>Learn</h1>
                <p className="text-base text-[#3D5A80]">
                  {getSubtitle()}
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>
      
      <main className="container mx-auto px-4 py-6">
        {/* Curriculum switcher — only when the school has more than one */}
        {showCurriculumSwitcher && (
          <div className="mb-5 flex flex-wrap items-center gap-2" data-testid="curriculum-switcher">
            <button
              onClick={() => setSelectedCurriculum(null)}
              className={`px-4 py-2 rounded-full border-3 border-[#1D3557] font-bold text-sm transition-colors ${!selectedCurriculum ? 'bg-[#1D3557] text-white' : 'bg-white text-[#1D3557] hover:bg-[#FFD23F]/20'}`}
              data-testid="curriculum-tab-all"
            >
              All
            </button>
            {activeCurricula.map(id => (
              <button
                key={id}
                onClick={() => setSelectedCurriculum(id)}
                className={`px-4 py-2 rounded-full border-3 border-[#1D3557] font-bold text-sm transition-colors ${selectedCurriculum === id ? 'bg-[#1D3557] text-white' : 'bg-white text-[#1D3557] hover:bg-[#FFD23F]/20'}`}
                data-testid={`curriculum-tab-${id}`}
              >
                {curriculumName(id)}
              </button>
            ))}
          </div>
        )}
        {/* Explanation Banner */}
        <div className="p-4 sm:p-5 mb-5 sm:mb-6 bg-gradient-to-r from-[#FFD23F] to-[#FFEB99] rounded-3xl border-3 border-[#1D3557] shadow-[4px_4px_0px_0px_#1D3557]">
          <h2 className="text-base sm:text-xl font-bold text-[#1D3557] mb-2" style={{ fontFamily: 'Fredoka' }}>
            📖 How Does Learning Work?
          </h2>
          <p className="text-[#1D3557]/90 text-sm sm:text-base leading-relaxed">
            Click on any <strong>topic</strong> below to start learning! Each topic has fun <strong>lessons, activities, and games</strong> that teach you about money.
            <span className="hidden sm:inline"> When you finish an activity, you&apos;ll earn ₹ to add to your wallet. The more you learn, the smarter you get with money!</span>
          </p>
        </div>
        
        {/* Topics List */}
        {topics.length === 0 ? (
          <p className="text-center text-[#3D5A80] py-4 text-lg">Exciting learning content is coming soon!</p>
        ) : (
          <div className="grid gap-5">
            {topics.map((topic, index) => {
              const isChild = user?.role === 'child';
              const isLocked = isChild && topic.is_unlocked === false;
              const isCompleted = isChild && topic.is_completed;
              const progressPercent = isChild && topic.total_content > 0 
                ? Math.round((topic.completed_count / topic.total_content) * 100) 
                : 0;
              
              return (
              <div 
                key={topic.topic_id} 
                className={`card-playful overflow-hidden ${showAnimations ? 'animate-bounce-in' : ''} ${isLocked ? 'opacity-70' : ''}`}
                style={showAnimations ? { animationDelay: `${index * 0.08}s` } : {}}
              >
                {/* Topic Header */}
                {isLocked ? (
                  <div 
                    className="flex items-center gap-5 p-5 bg-gray-100 cursor-not-allowed"
                    onClick={() => toast.info('Complete the previous topic to unlock this one!')}
                  >
                    {topic.thumbnail ? (
                      <div className="relative">
                        <img 
                          src={getAssetUrl(topic.thumbnail)} 
                          alt={topic.title} 
                          className="w-20 h-20 rounded-2xl border-3 border-gray-400 object-contain bg-white flex-shrink-0 grayscale"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30 rounded-2xl">
                          <Lock className="w-8 h-8 text-white" />
                        </div>
                      </div>
                    ) : (
                      <div className="w-20 h-20 rounded-2xl border-3 border-gray-400 bg-gray-300 flex items-center justify-center flex-shrink-0 relative">
                        <FolderOpen className="w-10 h-10 text-gray-500" />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30 rounded-2xl">
                          <Lock className="w-8 h-8 text-white" />
                        </div>
                      </div>
                    )}
                    
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="text-xl font-bold text-gray-500" style={{ fontFamily: 'Fredoka' }}>
                          {topic.title}
                        </h3>
                        <Lock className="w-5 h-5 text-gray-400" />
                      </div>
                      <p className="text-gray-400 mb-2 line-clamp-2">{topic.description}</p>
                      <div className="flex items-center gap-4 text-sm">
                        <span className="px-3 py-1 bg-gray-200 rounded-full text-gray-500 font-medium">
                          🔒 Locked
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                <Link 
                  to={`/learn/topic/${topic.topic_id}${gradeFilter !== null ? `?grade=${gradeFilter}` : ''}`}
                  className="flex items-center gap-3 sm:gap-5 p-4 sm:p-5 hover:bg-[#FFD23F]/10 transition-colors"
                >
                  {topic.thumbnail ? (
                    <div className="relative">
                      <img 
                        src={getAssetUrl(topic.thumbnail)} 
                        alt={topic.title} 
                        className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-3 ${isCompleted ? 'border-[#06D6A0]' : 'border-[#1D3557]'} object-contain bg-white flex-shrink-0`}
                      />
                      {isCompleted && (
                        <div className="absolute -top-2 -right-2 w-8 h-8 bg-[#06D6A0] rounded-full flex items-center justify-center border-2 border-white">
                          <CheckCircle className="w-5 h-5 text-white" />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-3 ${isCompleted ? 'border-[#06D6A0] bg-[#06D6A0]' : 'border-[#1D3557] bg-[#FFD23F]'} flex items-center justify-center flex-shrink-0 relative`}>
                      {isCompleted ? (
                        <CheckCircle className="w-8 h-8 sm:w-10 sm:h-10 text-white" />
                      ) : (
                        <FolderOpen className="w-8 h-8 sm:w-10 sm:h-10 text-[#1D3557]" />
                      )}
                    </div>
                  )}
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="text-base sm:text-xl font-bold text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
                        {topic.title}
                      </h3>
                      {isCompleted && (
                        <span className="px-2 py-0.5 bg-[#06D6A0] text-white text-xs font-bold rounded-full">
                          COMPLETE
                        </span>
                      )}
                    </div>
                    <p className="text-sm sm:text-base text-[#3D5A80] mb-2 line-clamp-2">{topic.description}</p>
                    <div className="flex items-center gap-2 sm:gap-4 text-xs sm:text-sm">
                      <span className="px-2.5 sm:px-3 py-1 bg-[#3D5A80]/10 rounded-full text-[#3D5A80] font-medium whitespace-nowrap">
                        {topic.subtopics?.length || 0} Lessons
                      </span>
                      <span className="px-2.5 sm:px-3 py-1 bg-[#06D6A0]/20 rounded-full text-[#06D6A0] font-medium whitespace-nowrap">
                        {(topic.content_count || 0) + (topic.subtopics?.reduce((sum, st) => sum + (st.content_count || 0), 0) || 0)} Items
                      </span>
                    </div>
                    {isChild && topic.total_content > 0 && (
                      <div className="mt-2">
                        <Progress value={progressPercent} className="h-2" />
                      </div>
                    )}
                  </div>
                  
                  <ChevronRight className="w-6 h-6 sm:w-8 sm:h-8 text-[#3D5A80] flex-shrink-0" />
                </Link>
                )}
                
                {/* Subtopics Preview */}
                {topic.subtopics?.length > 0 && !isLocked && (
                  <div className="border-t-3 border-[#1D3557]/20 px-5 py-4 bg-[#F8F9FA]">
                    <p className="text-sm font-medium text-[#3D5A80] mb-3">Quick access:</p>
                    <div className="flex flex-wrap gap-2">
                      {topic.subtopics.slice(0, 4).map((subtopic) => {
                        const subtopicLocked = isChild && subtopic.is_unlocked === false;
                        const subtopicCompleted = isChild && subtopic.is_completed;
                        
                        if (subtopicLocked) {
                          return (
                            <div
                              key={subtopic.topic_id}
                              className="flex items-center gap-2 px-4 py-2 bg-gray-100 rounded-xl border-2 border-gray-300 cursor-not-allowed opacity-60"
                              onClick={() => toast.info('Complete the previous subtopic first!')}
                            >
                              <Lock className="w-4 h-4 text-gray-400" />
                              <span className="text-sm font-medium text-gray-500">{subtopic.title}</span>
                            </div>
                          );
                        }
                        
                        return (
                        <Link
                          key={subtopic.topic_id}
                          to={`/learn/topic/${subtopic.topic_id}${gradeFilter !== null ? `?grade=${gradeFilter}` : ''}`}
                          className={`flex items-center gap-2 px-4 py-2 bg-white rounded-xl border-2 ${subtopicCompleted ? 'border-[#06D6A0] bg-[#06D6A0]/10' : 'border-[#1D3557]/30 hover:border-[#FFD23F] hover:bg-[#FFD23F]/10'} transition-all`}
                        >
                          {subtopicCompleted ? (
                            <CheckCircle className="w-5 h-5 text-[#06D6A0]" />
                          ) : subtopic.thumbnail ? (
                            <img src={getAssetUrl(subtopic.thumbnail)} alt="" className="w-6 h-6 rounded object-contain bg-gray-100" />
                          ) : (
                            <FolderOpen className="w-5 h-5 text-[#3D5A80]" />
                          )}
                          <span className={`text-sm font-medium ${subtopicCompleted ? 'text-[#06D6A0]' : 'text-[#1D3557]'}`}>{subtopic.title}</span>
                          {subtopic.content_count > 0 && (
                            <span className={`text-xs px-2 py-0.5 rounded-full ${subtopicCompleted ? 'bg-[#06D6A0] text-white' : 'bg-[#06D6A0]/20 text-[#06D6A0]'}`}>
                              {subtopic.content_count}
                            </span>
                          )}
                        </Link>
                      )})}
                      {topic.subtopics.length > 4 && (
                        <span className="px-4 py-2 text-sm text-[#3D5A80] font-medium">
                          +{topic.subtopics.length - 4} more
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )})}
          </div>
        )}
      </main>
    </div>
  );
}
