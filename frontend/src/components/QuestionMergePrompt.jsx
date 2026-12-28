import { createPortal } from 'react-dom';

const CHOICES = [
  { mode: 'add', label: 'Add these questions', style: 'bg-[#06D6A0]' },
  { mode: 'replace', label: 'Replace my questions', style: 'bg-[#FFD23F]' },
  { mode: 'keep', label: 'Keep only my questions', style: 'bg-white' },
];

export const QuestionMergePrompt = ({ resource, onChoose }) => createPortal(
  <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 pointer-events-auto" style={{ zIndex: 9999 }}>
    <div className="bg-white rounded-2xl border-4 border-[#1D3557] max-w-sm w-full p-5 space-y-3" role="alertdialog" data-testid="question-merge-prompt">
      <h3 className="font-bold text-lg text-[#1D3557]" style={{ fontFamily: 'Fredoka' }}>
        Your quest already has questions
      </h3>
      <p className="text-sm text-[#3D5A80]">
        “{resource.title}” comes with {resource.questions.length} question{resource.questions.length === 1 ? '' : 's'}.
      </p>
      {CHOICES.map((c) => (
        <button key={c.mode} type="button" onClick={() => onChoose(c.mode)} className={`w-full py-2 rounded-xl border-2 border-[#1D3557] font-bold text-[#1D3557] ${c.style}`} data-testid={`merge-${c.mode}-btn`}>
          {c.label}
        </button>
      ))}
    </div>
  </div>,
  document.body
);
