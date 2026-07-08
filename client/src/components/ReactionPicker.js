const EMOJIS = ['👍', '👎', '❤️', '🔥', '😂', '😮', '😢', '🎉', '🤔', '🙏', '💯', '👏'];

export default function ReactionPicker({ onSelect }) {
  return (
    <div className="flex gap-1 bg-white dark:bg-gray-700 border dark:border-gray-600 rounded-full px-2 py-1 shadow-lg">
      {EMOJIS.map(emoji => (
        <button
          key={emoji}
          onClick={() => onSelect(emoji)}
          className="text-xl hover:scale-125 transition-transform p-1"
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}