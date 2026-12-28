import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { uploadFile } from '@/utils/chunkedUpload';
import { getAssetUrl } from '@/App';

const LABELS = ['A', 'B', 'C', 'D'];
const BORDER = 'border-2 border-[#1D3557]/30';

export const padOptions = (options) => LABELS.map((_, i) => options?.[i] || '');

export const blankQuestion = () => ({
  question_id: `q_${crypto.randomUUID().slice(0, 12)}`,
  question_text: '',
  question_type: 'mcq',
  options: ['', '', '', ''],
  correct_answer: '',
  points: '',
});

const ChoiceAnswers = ({ q, index, namePrefix, onChange }) => {
  const multi = q.question_type === 'multi_select';
  const selected = Array.isArray(q.correct_answer) ? q.correct_answer : [];
  const toggle = (label, checked) =>
    onChange({ correct_answer: checked ? [...selected, label].sort() : selected.filter((a) => a !== label) });

  return (
    <div className="space-y-2">
      <label className="text-xs text-[#3D5A80] font-medium">
        Options (select {multi ? 'all correct answers' : 'correct answer'}):
      </label>
      {LABELS.map((label, oIndex) => (
        <div key={label} className="flex items-center gap-2">
          <input
            type={multi ? 'checkbox' : 'radio'}
            name={multi ? undefined : `${namePrefix}_${q.question_id}`}
            checked={multi ? selected.includes(label) : q.correct_answer === label}
            onChange={(e) => (multi ? toggle(label, e.target.checked) : onChange({ correct_answer: label }))}
            className="w-4 h-4 text-[#06D6A0]"
            data-testid={`question-correct-${index}-${label}`}
          />
          <span className="font-bold text-[#1D3557] w-6">{label}.</span>
          <Input
            value={q.options?.[oIndex] || ''}
            onChange={(e) => onChange({ options: padOptions(q.options).map((o, i) => (i === oIndex ? e.target.value : o)) })}
            placeholder={`Option ${label}`}
            className={`flex-1 ${BORDER}`}
            data-testid={`question-option-${index}-${label}`}
          />
        </div>
      ))}
    </div>
  );
};

const TrueFalseAnswer = ({ q, index, namePrefix, onChange }) => (
  <div className="space-y-2">
    <label className="text-xs text-[#3D5A80] font-medium">Select correct answer:</label>
    <div className="flex gap-6">
      {['True', 'False'].map((value) => {
        const color = value === 'True' ? 'text-green-600' : 'text-red-600';
        return (
          <label key={value} className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name={`${namePrefix}_tf_${q.question_id}`}
              checked={q.correct_answer === value}
              onChange={() => onChange({ correct_answer: value })}
              className={`w-5 h-5 ${color}`}
              data-testid={`question-correct-${index}-${value}`}
            />
            <span className={`font-bold ${color}`}>{value}</span>
          </label>
        );
      })}
    </div>
  </div>
);

const NumberAnswer = ({ q, index, onChange }) => (
  <div>
    <label className="text-xs text-[#3D5A80] font-medium">Correct Answer (number):</label>
    <Input
      type="number"
      step="0.01"
      value={q.correct_answer ?? ''}
      onChange={(e) => {
        // Allow up to 2 decimal places
        if (/^-?\d*\.?\d{0,2}$/.test(e.target.value)) onChange({ correct_answer: e.target.value });
      }}
      placeholder="Enter the correct number"
      className={`mt-1 ${BORDER}`}
      data-testid={`question-value-${index}`}
    />
  </div>
);

const QuestionImage = ({ q, onChange }) => {
  const upload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const res = await uploadFile(file, 'quest', '/upload/quest-asset');
      onChange({ image_url: res.url });
      toast.success('Question image uploaded!');
    } catch (error) {
      toast.error('Image upload failed');
    }
  };

  return (
    <div className="mb-2 flex items-center gap-2">
      <Input type="file" accept="image/*" onChange={upload} className={`${BORDER} text-xs h-8`} />
      {q.image_url && (
        <div className="relative flex-shrink-0">
          <img src={getAssetUrl(q.image_url)} alt="" className="h-10 w-10 rounded object-cover border border-[#1D3557]/20" />
          <button type="button" onClick={() => onChange({ image_url: '' })} className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full w-4 h-4 flex items-center justify-center text-xs">×</button>
        </div>
      )}
    </div>
  );
};

const QuestionCard = ({ q, index, namePrefix, pointsPlaceholder, onChange, onRemove }) => (
  <div className="bg-[#E0FBFC] rounded-xl p-3 border-2 border-[#1D3557]/20" data-testid={`question-card-${index}`}>
    <div className="flex items-center justify-between mb-2">
      <span className="text-sm font-bold text-[#3D5A80]">Q{index + 1}</span>
      <button type="button" onClick={onRemove} className="text-[#EE6C4D] text-sm" data-testid={`question-remove-${index}`}>Remove</button>
    </div>
    <Input
      placeholder="Question text"
      value={q.question_text}
      onChange={(e) => onChange({ question_text: e.target.value })}
      className={`${BORDER} mb-2`}
      data-testid={`question-text-${index}`}
    />
    <QuestionImage q={q} onChange={onChange} />
    <div className="grid grid-cols-2 gap-2 mb-2">
      <Select
        value={q.question_type}
        onValueChange={(v) => onChange({ question_type: v, correct_answer: v === 'multi_select' ? [] : '' })}
      >
        <SelectTrigger className={BORDER} data-testid={`question-type-${index}`}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="mcq">Multiple Choice</SelectItem>
          <SelectItem value="multi_select">Multi-Select</SelectItem>
          <SelectItem value="true_false">True/False</SelectItem>
          <SelectItem value="value">Number Entry</SelectItem>
        </SelectContent>
      </Select>
      <Input
        type="number"
        min="1"
        placeholder={pointsPlaceholder}
        value={q.points || ''}
        onChange={(e) => onChange({ points: parseInt(e.target.value) || 0 })}
        className={BORDER}
        data-testid={`question-points-${index}`}
      />
    </div>
    {['mcq', 'multi_select'].includes(q.question_type) && <ChoiceAnswers q={q} index={index} namePrefix={namePrefix} onChange={onChange} />}
    {q.question_type === 'true_false' && <TrueFalseAnswer q={q} index={index} namePrefix={namePrefix} onChange={onChange} />}
    {q.question_type === 'value' && <NumberAnswer q={q} index={index} onChange={onChange} />}
  </div>
);

export const QuestionsEditor = ({ questions, setQuestions, namePrefix, pointsPlaceholder, emptyText }) => {
  const total = questions.reduce((sum, q) => sum + (parseFloat(q.points) || 0), 0);
  const change = (index, patch) => setQuestions((list) => list.map((q, i) => (i === index ? { ...q, ...patch } : q)));

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <label className="text-sm font-bold text-[#1D3557]">
          Questions ({questions.length}) {total > 0 && `- Total: ${total} XP`}
        </label>
        <button type="button" onClick={() => setQuestions((list) => [...list, blankQuestion()])} className="text-sm text-[#06D6A0] hover:underline font-bold" data-testid="add-question-btn">
          + Add Question
        </button>
      </div>
      {questions.length === 0 && <p className="text-sm text-[#3D5A80] bg-[#E0FBFC] p-3 rounded-lg">{emptyText}</p>}
      <div className="space-y-4 max-h-60 overflow-y-auto">
        {questions.map((q, index) => (
          <QuestionCard
            key={q.question_id}
            q={q}
            index={index}
            namePrefix={namePrefix}
            pointsPlaceholder={pointsPlaceholder}
            onChange={(patch) => change(index, patch)}
            onRemove={() => setQuestions((list) => list.filter((_, i) => i !== index))}
          />
        ))}
      </div>
    </div>
  );
};
