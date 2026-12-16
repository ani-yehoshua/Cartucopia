import NotFound from '@/components/kitchen/not-found';

// Unknown paths render inside the kitchen, as they did in the original app.
export default function MissingPage() {
  return <NotFound />;
}
