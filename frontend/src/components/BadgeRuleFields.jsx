import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const RULES = [
  { value: 'manual', label: 'Not earned automatically' },
  { value: 'savings_total', label: 'Total saved reaches', unit: '₹' },
  { value: 'investments_made', label: 'Investments made', unit: 'investments' },
  { value: 'streak_days', label: 'Learning streak reaches', unit: 'days' },
  { value: 'quests_completed', label: 'Quests completed', unit: 'quests' },
  { value: 'giving_total', label: 'Total given reaches', unit: '₹ / XP' },
  { value: 'coins_earned', label: 'Total XP earned reaches', unit: 'XP' },
  { value: 'store_purchase', label: 'First store purchase' },
  { value: 'jar_transfer', label: 'First transfer between jars' },
  { value: 'quest_complete', label: 'First quest completed' },
  { value: 'gift_given', label: 'First gift given' },
  { value: 'gift_received', label: 'First gift received' },
  { value: 'stock_buy', label: 'First shares bought' },
  { value: 'stock_profit', label: 'First profit from shares' },
  { value: 'garden_plant', label: 'First seed planted' },
  { value: 'garden_profit', label: 'First crop sold' },
  { value: 'activity_complete', label: 'First activity completed' },
  { value: 'goal_created', label: 'First savings goal created' },
  { value: 'saving_made', label: 'First saving toward a goal' },
  { value: 'goal_achieved', label: 'First savings goal reached' },
];

export const badgeRuleLabel = (badge) => {
  const rule = RULES.find((r) => r.value === (badge.trigger || 'manual'));
  if (!rule) return badge.trigger;
  return rule.unit ? `${rule.label} ${badge.requirement_value || 1} ${rule.unit}` : rule.label;
};

export const BadgeRuleFields = ({ formData, setFormData }) => {
  const unit = RULES.find((r) => r.value === formData.trigger)?.unit;
  return (
    <div className="grid grid-cols-2 gap-4">
      <div className={unit ? '' : 'col-span-2'}>
        <label className="text-sm font-medium mb-1 block">How it's earned</label>
        <Select value={formData.trigger} onValueChange={(v) => setFormData({ ...formData, trigger: v })}>
          <SelectTrigger data-testid="badge-rule-select"><SelectValue /></SelectTrigger>
          <SelectContent>
            {RULES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {unit && (
        <div>
          <label className="text-sm font-medium mb-1 block">Target ({unit})</label>
          <Input
            type="number"
            min="1"
            data-testid="badge-target-input"
            value={formData.requirement_value}
            onChange={(e) => setFormData({ ...formData, requirement_value: parseInt(e.target.value) || '' })}
          />
        </div>
      )}
    </div>
  );
};
