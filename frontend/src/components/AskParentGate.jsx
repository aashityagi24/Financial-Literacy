import { LogOut, RefreshCw } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

const stay = (e) => e.preventDefault();

export default function AskParentGate({ name, onLogout }) {
  const firstName = name?.split(' ')[0];
  return (
    <Dialog open modal>
      <DialogContent
        className="max-w-md w-[92vw] rounded-3xl border-0 bg-white p-8 text-center [&>button.absolute]:hidden"
        onPointerDownOutside={stay}
        onEscapeKeyDown={stay}
        onInteractOutside={stay}
        data-testid="ask-parent-gate"
      >
        <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-[#ECE6F7] text-5xl" aria-hidden="true">🐷</div>
        <DialogTitle className="text-center text-2xl font-bold text-[#1A1A1A]" style={{ fontFamily: 'Fredoka' }}>
          {firstName ? `Time for a little break, ${firstName}!` : 'Time for a little break!'}
        </DialogTitle>
        <DialogDescription className="text-center text-base text-[#6B6459]">
          Ask your parent to renew CoinQuest so you can keep learning. Your XP, badges and savings are safe and waiting for you.
        </DialogDescription>
        <Button
          onClick={() => window.location.reload()}
          className="h-12 w-full rounded-full bg-[#5B2C82] text-base font-bold text-white hover:bg-[#4A2369]"
          data-testid="ask-parent-check-again-btn"
        >
          <RefreshCw className="mr-2 h-4 w-4" /> My parent renewed it
        </Button>
        <Button variant="ghost" onClick={() => onLogout?.()} className="w-full text-[#6B6459]" data-testid="ask-parent-logout-btn">
          <LogOut className="mr-2 h-4 w-4" /> Log out
        </Button>
      </DialogContent>
    </Dialog>
  );
}
