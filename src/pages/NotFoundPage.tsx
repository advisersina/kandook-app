import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button, Card, EmptyState } from '../components/ui';

export default function NotFoundPage() {
  return (
    <Card>
      <EmptyState
        icon={<Compass size={22} />}
        title="این صفحه پیدا نشد"
        description="نشانی وارد‌شده در این نسخه وجود ندارد. به خانه برگردید و از منوی اصلی ادامه دهید."
        action={
          <Link to="/">
            <Button>بازگشت به خانه</Button>
          </Link>
        }
      />
    </Card>
  );
}
