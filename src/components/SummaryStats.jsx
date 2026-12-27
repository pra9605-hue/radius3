import { BedDouble, Droplets, Layers, Phone, Star, Utensils } from 'lucide-react';

export default function SummaryStats({ places, activeCategory, onSelectCategory }) {
  const total = places.length;
  const food = places.filter((p) => p.category === 'food');
  const stay = places.filter((p) => p.category === 'stay');
  const water = places.filter((p) => p.category === 'water');
  const withPhone = places.filter((p) => Boolean(p.phone)).length;
  const withRating = places.filter((p) => p.rating !== null || p.localRatingAvg !== null).length;
  const freeWater = water.filter((p) => p.attributes?.fee === false).length;

  const cards = [
    {
      key: 'all',
      label: 'All in 3 km',
      count: total,
      sub: `${withPhone} phone · ${withRating} rated`,
      icon: Layers,
      accent: 'text-[#14201C] bg-[#F0F2EE]',
      activeRing: 'border-[#14201C] bg-white shadow-sm ring-1 ring-[#14201C]/10',
    },
    {
      key: 'food',
      label: 'Food & Meals',
      count: food.length,
      sub: `${food.filter((p) => p.phone).length} with phone`,
      icon: Utensils,
      accent: 'text-[#D95D24] bg-[#FDF1EB]',
      activeRing: 'border-[#D95D24] bg-[#FDF9F6] shadow-sm ring-1 ring-[#D95D24]/20',
    },
    {
      key: 'stay',
      label: 'Stay & Lodging',
      count: stay.length,
      sub: `${stay.filter((p) => p.phone).length} with phone`,
      icon: BedDouble,
      accent: 'text-[#2B59C3] bg-[#EDF2FC]',
      activeRing: 'border-[#2B59C3] bg-[#F7F9FE] shadow-sm ring-1 ring-[#2B59C3]/20',
    },
    {
      key: 'water',
      label: 'Water & Refill',
      count: water.length,
      sub: `${freeWater} free stations`,
      icon: Droplets,
      accent: 'text-[#0B828C] bg-[#EAF6F7]',
      activeRing: 'border-[#0B828C] bg-[#F5FBFB] shadow-sm ring-1 ring-[#0B828C]/20',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          const active = activeCategory === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => onSelectCategory(card.key)}
              className={`group flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                active
                  ? card.activeRing
                  : 'border-[#E2E6E1] bg-white hover:border-[#C5CEC7] hover:shadow-xs'
              }`}
            >
              <div>
                <p className="text-xs font-semibold text-[#54645E]">{card.label}</p>
                <p className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#14201C] sm:text-3xl">
                  {card.count}
                </p>
                <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7A74]">
                  {card.key === 'all' ? (
                    <>
                      <Phone className="h-3 w-3" /> {withPhone} · <Star className="h-3 w-3" /> {withRating}
                    </>
                  ) : (
                    card.sub
                  )}
                </p>
              </div>
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${card.accent}`}>
                <Icon className="h-5 w-5" />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
