import { useEffect, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { API } from '@/App';
import { Switch } from '@/components/ui/switch';

export const AutoNewsSwitch = ({ news }) => {
  const [auto, setAuto] = useState(null);

  useEffect(() => {
    axios.get(`${API}/admin/stock-news/auto`)
      .then((res) => setAuto(res.data))
      .catch(() => toast.error('Failed to load automatic news setting'));
  }, [news]);

  if (!auto) return null;

  const toggle = async (enabled) => {
    try {
      await axios.put(`${API}/admin/stock-news/auto`, { enabled });
      setAuto({ ...auto, enabled });
      toast.success(enabled ? 'Automatic news is on' : 'Automatic news is off');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Failed to save setting');
    }
  };

  return (
    <div className="flex items-start gap-3 border rounded-lg p-4 mb-4" data-testid="auto-news-panel">
      <Switch checked={auto.enabled} onCheckedChange={toggle} data-testid="auto-news-switch" />
      <div className="text-sm">
        <p className="font-medium">Publish stories automatically (2–3 a day, different companies)</p>
        <p className="text-muted-foreground" data-testid="auto-news-ready-count">
          {auto.ready_stories} {auto.ready_stories === 1 ? 'story' : 'stories'} in rotation. A story joins when it is
          Positive or Negative with a percentage, dated today or earlier, and not a prediction. Stories repeat once
          all have run.
        </p>
      </div>
    </div>
  );
};
