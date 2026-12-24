import type { Category } from "@splitwise/core";

const WORDS: [Category, RegExp][] = [
  ["fuel", /\b(petrol|diesel|fuel|cng)\b/],
  ["flights", /\b(flights?|indigo|vistara|air india)\b/],
  [
    "transport",
    /\b(cabs?|taxi|uber|ola|rapido|auto|train|irctc|bus|metro|toll|parking|scooty|bike rent(al)?)\b/,
  ],
  ["drinks", /\b(beers?|wine|bar|drinks?|alcohol|whisky|rum|cocktails?)\b/],
  [
    "groceries",
    /\b(grocer(y|ies)|vegetables|sabzi|milk|blinkit|zepto|instamart|bigbasket|dmart|kirana)\b/,
  ],
  [
    "food",
    /\b(breakfast|lunch|dinner|snacks?|food|chai|tea|coffee|cafe|pizza|biryani|thali|dosa|swiggy|zomato|restaurant|dhaba|ice cream)\b/,
  ],
  ["stay", /\b(hotel|hostel|airbnb|oyo|stay|villa|resort|homestay|room)\b/],
  ["rent", /\b(rent|deposit|maintenance)\b/],
  ["utilities", /\b(electricity|wifi|internet|broadband|water|gas|recharge|maid|cook)\b/],
  ["activities", /\b(tickets?|movie|museum|entry|scuba|trek|safari|concert|game|rafting)\b/],
  ["shopping", /\b(shopping|clothes|amazon|flipkart|myntra|souvenirs?)\b/],
  ["health", /\b(medicines?|doctor|pharmacy|hospital|clinic)\b/],
  ["gifts", /\b(gifts?|cake|birthday|flowers)\b/],
];

/** A first guess from the description. Only used until someone picks a category themselves. */
export function guessCategory(description: string): Category {
  const text = description.toLowerCase();
  return WORDS.find(([, words]) => words.test(text))?.[0] ?? "general";
}
