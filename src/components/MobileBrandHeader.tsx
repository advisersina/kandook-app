import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BrandLockup } from './Brand';

export const mobileHeaderActionClass =
  'relative grid h-11 w-11 place-items-center rounded-[16px] border border-white/15 bg-white/10 text-white transition active:bg-white/20';

export function MobileBrandHeader({ right, left }: { right?: ReactNode; left?: ReactNode }) {
  return (
    <header className="safe-top sticky top-0 z-30 bg-gradient-to-br from-forest to-night lg:hidden">
      <div className="grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4">
        <div className="flex justify-start">{right}</div>
        <Link to="/" aria-label="خانه یارمک" className="justify-self-center">
          <BrandLockup dark />
        </Link>
        <div className="flex justify-end">{left}</div>
      </div>
    </header>
  );
}
