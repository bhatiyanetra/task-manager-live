const EMOJIS = ['👍', '👎', '❤️', '🔥', '😂', '😮', '😢', '🎉', '🤔', '🙏', '💯', '👏'];

export default function ReactionPicker({ onSelect }) {
  return (
    <div className="flex gap-1 bg-[#161a24] border border-white/[0.08] rounded-full px-2 py-1 shadow-2xl">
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