import { Crosshair, Flame, Rocket, Shield, Sparkles, Wrench, Zap } from 'lucide-react';
import type { PowerUpType } from '../../shared/gameData';

interface Props {
  type: PowerUpType;
  className?: string;
}

export function PowerUpIcon({ type, className = 'w-6 h-6' }: Props) {
  switch (type) {
    case 'homing_rocket':
      return <Rocket className={className} />;
    case 'triple_rocket':
      return <Flame className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'turbo':
      return <Zap className={className} />;
    case 'emp_mine':
      return <Sparkles className={className} />;
    case 'repair':
      return <Wrench className={className} />;
    default:
      return <Crosshair className={className} />;
  }
}
