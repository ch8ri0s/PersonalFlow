// Migration shim: re-export design-system atoms from src/renderer/src/ui
// Gradually switch imports to this file or directly to ../../ui/*

export { Button } from '../../ui/Button';
export { Input } from '../../ui/Input';
export { Select, SelectItem } from '../../ui/Select';
export { Switch } from '../../ui/Switch';
export { Badge } from '../../ui/Badge';
export { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../../ui/Card';

// Keep dropdown/menu components local for now; they are already modernized here
export { 
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
} from '../../ui/DropdownMenu';

