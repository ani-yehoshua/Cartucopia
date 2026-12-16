export type MealCategory = 'breakfast' | 'entree' | 'soup' | 'side' | 'snack';

/** Where an imported recipe came from, shown as a credit with a link back. */
export type MealSource = {
  url: string;
  platform?: 'tiktok' | 'instagram' | 'youtube' | 'web';
  siteName?: string;
  creatorName?: string;
  creatorHandle?: string;
};

export type Meal = {
  id: string;
  name: string;
  category: MealCategory;
  description: string;
  ingredients: string[];
  prepMinutes: number;
  instructions?: string[];
  servings?: number;
  estimatedCostPerServing?: number;
  tags?: string[];
  imageUrl?: string;
  isStarter?: boolean;
  sharedBy?: { username: string; displayName: string };
  source?: MealSource;
};

export type PlannedMeal = Meal & { dishFormat?: string; whyDifferent?: string };
