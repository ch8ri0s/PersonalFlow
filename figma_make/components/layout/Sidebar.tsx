import { 
  LayoutDashboard, 
  Users, 
  Building2, 
  Network, 
  Settings, 
  User,
  LogOut
} from 'lucide-react';
import { Button } from '../ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Separator } from '../ui/separator';

interface SidebarProps {
  activeRoute?: string;
  onNavigate?: (route: string) => void;
}

export function Sidebar({ activeRoute = 'dashboard', onNavigate }: SidebarProps) {
  const navigationItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'contacts', label: 'Contacts', icon: Users },
    { id: 'companies', label: 'Companies', icon: Building2 },
    { id: 'network', label: 'Network', icon: Network },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="w-64 bg-sidebar border-r border-sidebar-border flex flex-col">
      {/* Logo/Brand */}
      <div className="p-6">
        <h1 className="text-xl font-semibold text-sidebar-foreground">CRM Knowledge</h1>
      </div>
      
      {/* Navigation */}
      <nav className="flex-1 px-4 space-y-2">
        {navigationItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          
          return (
            <Button
              key={item.id}
              variant={isActive ? "secondary" : "ghost"}
              className="w-full justify-start h-10 px-3"
              onClick={() => onNavigate?.(item.id)}
            >
              <Icon className="mr-3 h-4 w-4" />
              {item.label}
            </Button>
          );
        })}
      </nav>
      
      <Separator className="mx-4" />
      
      {/* Profile section */}
      <div className="p-4 space-y-3">
        <div className="flex items-center space-x-3">
          <Avatar className="h-8 w-8">
            <AvatarImage src="/placeholder-avatar.jpg" />
            <AvatarFallback>JD</AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-sm text-sidebar-foreground truncate">John Doe</p>
            <p className="text-xs text-sidebar-foreground/60 truncate">john@example.com</p>
          </div>
        </div>
        
        <Button variant="ghost" size="sm" className="w-full justify-start h-8 px-2">
          <User className="mr-2 h-3 w-3" />
          Profile
        </Button>
        
        <Button variant="ghost" size="sm" className="w-full justify-start h-8 px-2">
          <LogOut className="mr-2 h-3 w-3" />
          Log out
        </Button>
      </div>
    </div>
  );
}