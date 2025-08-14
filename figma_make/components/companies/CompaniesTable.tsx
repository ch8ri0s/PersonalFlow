import { useState } from 'react';
import { Search, Plus, Download, Upload, MoreHorizontal, Edit, Trash2, Building2 } from 'lucide-react';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Checkbox } from '../ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';

interface Company {
  id: string;
  name: string;
  industry: string;
  size: string;
  website: string;
  location: string;
  contactCount: number;
  tags: string[];
  lastInteraction: string;
  relationship: 'client' | 'prospect' | 'partner' | 'vendor';
}

export function CompaniesTable() {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const [relationshipFilter, setRelationshipFilter] = useState<string>('all');

  const companies: Company[] = [
    {
      id: '1',
      name: 'TechCorp',
      industry: 'Technology',
      size: '500-1000',
      website: 'techcorp.com',
      location: 'San Francisco, CA',
      contactCount: 5,
      tags: ['saas', 'enterprise'],
      lastInteraction: '2024-01-10',
      relationship: 'client'
    },
    {
      id: '2',
      name: 'StartupXYZ',
      industry: 'Fintech',
      size: '10-50',
      website: 'startupxyz.com',
      location: 'New York, NY',
      contactCount: 2,
      tags: ['startup', 'fintech'],
      lastInteraction: '2024-01-05',
      relationship: 'prospect'
    },
    {
      id: '3',
      name: 'Design Co',
      industry: 'Design',
      size: '50-100',
      website: 'designco.com',
      location: 'Austin, TX',
      contactCount: 3,
      tags: ['creative', 'agency'],
      lastInteraction: '2024-01-08',
      relationship: 'partner'
    },
    {
      id: '4',
      name: 'Acme Inc',
      industry: 'Manufacturing',
      size: '1000+',
      website: 'acme.com',
      location: 'Chicago, IL',
      contactCount: 7,
      tags: ['enterprise', 'manufacturing'],
      lastInteraction: '2024-01-01',
      relationship: 'vendor'
    },
  ];

  const filteredCompanies = companies.filter(company => {
    const matchesSearch = company.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         company.industry.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         company.location.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRelationship = relationshipFilter === 'all' || company.relationship === relationshipFilter;
    return matchesSearch && matchesRelationship;
  });

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedCompanies(filteredCompanies.map(c => c.id));
    } else {
      setSelectedCompanies([]);
    }
  };

  const handleSelectCompany = (companyId: string, checked: boolean) => {
    if (checked) {
      setSelectedCompanies(prev => [...prev, companyId]);
    } else {
      setSelectedCompanies(prev => prev.filter(id => id !== companyId));
    }
  };

  const getRelationshipBadgeVariant = (relationship: Company['relationship']) => {
    switch (relationship) {
      case 'client': return 'default';
      case 'prospect': return 'secondary';
      case 'partner': return 'outline';
      case 'vendor': return 'destructive';
      default: return 'default';
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1>Companies</h1>
          <p className="text-muted-foreground">Manage your company relationships</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm">
            <Upload className="mr-2 h-4 w-4" />
            Import
          </Button>
          <Button variant="outline" size="sm">
            <Download className="mr-2 h-4 w-4" />
            Export
          </Button>
          <Button size="sm">
            <Plus className="mr-2 h-4 w-4" />
            Add Company
          </Button>
        </div>
      </div>

      {/* Filters and Search */}
      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search companies..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={relationshipFilter} onValueChange={setRelationshipFilter}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Relationships</SelectItem>
            <SelectItem value="client">Client</SelectItem>
            <SelectItem value="prospect">Prospect</SelectItem>
            <SelectItem value="partner">Partner</SelectItem>
            <SelectItem value="vendor">Vendor</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Bulk Actions */}
      {selectedCompanies.length > 0 && (
        <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
          <span className="text-sm">{selectedCompanies.length} companies selected</span>
          <Button variant="destructive" size="sm">
            <Trash2 className="mr-2 h-4 w-4" />
            Delete Selected
          </Button>
        </div>
      )}

      {/* Table */}
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">
                <Checkbox
                  checked={selectedCompanies.length === filteredCompanies.length && filteredCompanies.length > 0}
                  onCheckedChange={handleSelectAll}
                />
              </TableHead>
              <TableHead>Company</TableHead>
              <TableHead>Industry</TableHead>
              <TableHead>Size</TableHead>
              <TableHead>Location</TableHead>
              <TableHead>Contacts</TableHead>
              <TableHead>Tags</TableHead>
              <TableHead>Relationship</TableHead>
              <TableHead>Last Interaction</TableHead>
              <TableHead className="w-12"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredCompanies.map((company) => (
              <TableRow key={company.id}>
                <TableCell>
                  <Checkbox
                    checked={selectedCompanies.includes(company.id)}
                    onCheckedChange={(checked) => handleSelectCompany(company.id, checked as boolean)}
                  />
                </TableCell>
                <TableCell>
                  <div className="flex items-center space-x-3">
                    <div className="h-8 w-8 bg-muted rounded-lg flex items-center justify-center">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="font-medium cursor-pointer hover:text-primary">
                        {company.name}
                      </div>
                      <div className="text-sm text-muted-foreground">{company.website}</div>
                    </div>
                  </div>
                </TableCell>
                <TableCell>{company.industry}</TableCell>
                <TableCell>{company.size}</TableCell>
                <TableCell>{company.location}</TableCell>
                <TableCell>
                  <Badge variant="outline">{company.contactCount}</Badge>
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    {company.tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="text-xs">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={getRelationshipBadgeVariant(company.relationship)}>
                    {company.relationship}
                  </Badge>
                </TableCell>
                <TableCell>{new Date(company.lastInteraction).toLocaleDateString()}</TableCell>
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem>
                        <Edit className="mr-2 h-4 w-4" />
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive">
                        <Trash2 className="mr-2 h-4 w-4" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}