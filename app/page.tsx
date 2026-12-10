import Journal from '@/components/Journal';
import { localStorageEnabled } from '@/lib/blob';

export const dynamic = 'force-dynamic';

export default function Page() {
  return <Journal localStorage={localStorageEnabled()} />;
}
