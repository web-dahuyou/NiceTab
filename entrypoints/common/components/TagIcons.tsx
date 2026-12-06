import type { ComponentProps } from 'react';
import {
  LockOutlined,
  ProductOutlined,
  PushpinOutlined,
  StarOutlined,
  TagOutlined,
} from '@ant-design/icons';

type IconProps = Pick<ComponentProps<typeof LockOutlined>, 'aria-hidden' | 'style'> & {
  isLocked?: boolean;
};

export function TagIcon({
  isStatic,
  isLocked,
  ...props
}: IconProps & { isStatic?: boolean }) {
  if (isStatic) return <PushpinOutlined {...props} />;
  return isLocked ? <LockOutlined {...props} /> : <TagOutlined {...props} />;
}

export function TabGroupIcon({
  isLocked,
  isStarred,
  ...props
}: IconProps & { isStarred?: boolean }) {
  if (isLocked) return <LockOutlined {...props} />;
  return isStarred ? <StarOutlined {...props} /> : <ProductOutlined {...props} />;
}
