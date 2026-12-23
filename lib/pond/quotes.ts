/**
 * The letters: one line each, a number, the words, who wrote them, and where.
 * Koi people have left remember only the number, so a quote keeps its number for good, and a
 * number is never used again for another quote. The database knows the numbers 1 to 25; for more,
 * change the check on "quote" in supabase/setup.sql too.
 */
export type Quote = { id: number; words: string; author: string; title: string };

export const QUOTES: Quote[] = [
  { id: 1, words: "Isn't it nice to think that tomorrow is a new day with no mistakes in it yet?", author: "L. M. Montgomery", title: "Anne of Green Gables" },
  { id: 2, words: "Kindred spirits are not so scarce as I used to think.", author: "L. M. Montgomery", title: "Anne of Green Gables" },
  { id: 3, words: "Isn't it splendid there are so many things to like in this world?", author: "L. M. Montgomery", title: "Anne of Green Gables" },
  { id: 4, words: "Sit still my heart, do not raise your dust. Let the world find its way to you.", author: "Rabindranath Tagore", title: "Stray Birds" },
  { id: 5, words: "If you shed tears when you miss the sun, you also miss the stars.", author: "Rabindranath Tagore", title: "Stray Birds" },
  { id: 6, words: "The stars are not afraid to appear like fireflies.", author: "Rabindranath Tagore", title: "Stray Birds" },
  { id: 7, words: "I'm not afraid of storms, for I'm learning how to sail my ship.", author: "Louisa May Alcott", title: "Little Women" },
  { id: 8, words: "There is always light behind the clouds.", author: "Louisa May Alcott", title: "Little Women" },
  // To Ellen, April 8, 1854.
  { id: 9, words: "Finish every day and be done with it. You have done what you could.", author: "Ralph Waldo Emerson", title: "letter to his daughter" },
  { id: 10, words: "There is nothing like staying at home for real comfort.", author: "Jane Austen", title: "Emma" },
  { id: 11, words: "It's no use going back to yesterday, because I was a different person then.", author: "Lewis Carroll", title: "Alice's Adventures in Wonderland" },
  { id: 12, words: "I would always rather be happy than dignified.", author: "Charlotte Brontë", title: "Jane Eyre" },
  { id: 13, words: "What do we live for, if it is not to make life less difficult to each other?", author: "George Eliot", title: "Middlemarch" },
  { id: 14, words: "Come what come may, time and the hour runs through the roughest day.", author: "William Shakespeare", title: "Macbeth" },
  { id: 15, words: "The evening sky to me is like a window, and a lighted lamp, and a waiting behind it.", author: "Rabindranath Tagore", title: "Stray Birds" },
  { id: 16, words: "Once we dreamt that we were strangers. We wake up to find that we were dear to each other.", author: "Rabindranath Tagore", title: "Stray Birds" },
  { id: 17, words: "It is the little things that I leave behind for my loved ones,—great things are for everyone.", author: "Rabindranath Tagore", title: "Stray Birds" },
  { id: 18, words: "Rest belongs to the work as the eyelids to the eyes.", author: "Rabindranath Tagore", title: "Stray Birds" },
  { id: 19, words: "Not hammerstrokes, but dance of the water sings the pebbles into perfection.", author: "Rabindranath Tagore", title: "Stray Birds" },
  { id: 20, words: "I care for myself. The more solitary, the more friendless, the more unsustained I am, the more I will respect myself.", author: "Charlotte Brontë", title: "Jane Eyre" },
  { id: 21, words: "Do not linger to gather flowers to keep them, but walk on, for flowers will keep themselves blooming all your way.", author: "Rabindranath Tagore", title: "Stray Birds" },
  { id: 22, words: "Hope and keep busy.", author: "Louisa May Alcott", title: "Little Women" },
  { id: 23, words: "Tiny grass, your steps are small, but you possess the earth under your tread.", author: "Rabindranath Tagore", title: "Stray Birds" },
  { id: 24, words: "The night opens the flowers in secret and allows the day to get thanks.", author: "Rabindranath Tagore", title: "Stray Birds" },
  { id: 25, words: "I'm so glad I live in a world where there are Octobers.", author: "L. M. Montgomery", title: "Anne of Green Gables" },
];
