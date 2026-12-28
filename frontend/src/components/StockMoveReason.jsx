import { Newspaper } from 'lucide-react';

const signed = (n) => `${n > 0 ? '+' : ''}${n}%`;
const tone = (n) => (n >= 0 ? 'text-[#10B981]' : 'text-red-400');

export const StockMoveReason = ({ stock }) => {
  const story = stock.today_stories?.[0];
  if (!story) {
    if (!stock.daily_change) return null;
    return (
      <p className="text-xs text-gray-500 mb-3" data-testid={`stock-reason-normal-${stock.ticker}`}>
        Normal daily ups and downs. No news today.
      </p>
    );
  }
  return (
    <div className="bg-[#374151]/50 rounded-lg p-2 mb-3" data-testid={`stock-reason-${stock.ticker}`}>
      <p className="flex items-center gap-1 text-xs text-gray-400">
        <Newspaper className="w-3 h-3" /> Why it moved
        <span className={`ml-auto font-medium ${tone(story.change_percent)}`}>{signed(story.change_percent)}</span>
      </p>
      <p className="text-sm text-white font-medium line-clamp-2">{story.title}</p>
      <p className="text-xs text-[#10B981] mt-0.5">Tap to read</p>
    </div>
  );
};

export const StockStories = ({ stock }) => {
  if (!stock.today_stories?.length) return null;
  return (
    <div data-testid="stock-detail-stories">
      <p className="text-sm text-gray-400 mb-2">Why it moved today</p>
      <div className="space-y-2">
        {stock.today_stories.map((story) => (
          <div key={story.news_id} className="bg-[#374151]/50 rounded-lg p-3">
            <p className="text-sm font-medium">
              {story.title}{' '}
              <span className={tone(story.change_percent)}>{signed(story.change_percent)}</span>
            </p>
            {story.description && <p className="text-sm text-gray-300 mt-1">{story.description}</p>}
          </div>
        ))}
      </div>
    </div>
  );
};
