import { useEffect, useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { ZoomIn, ZoomOut, Maximize, Filter } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';

interface Node {
  id: string;
  name: string;
  type: 'contact' | 'company';
  x: number;
  y: number;
  connections: number;
}

interface Connection {
  source: string;
  target: string;
  relationship: string;
}

export function NetworkGraph() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);
  const [zoom, setZoom] = useState(1);
  const [filter, setFilter] = useState('all');

  const nodes: Node[] = [
    { id: '1', name: 'Sarah Johnson', type: 'contact', x: 300, y: 200, connections: 3 },
    { id: '2', name: 'TechCorp', type: 'company', x: 500, y: 200, connections: 5 },
    { id: '3', name: 'Mike Chen', type: 'contact', x: 400, y: 100, connections: 2 },
    { id: '4', name: 'StartupXYZ', type: 'company', x: 600, y: 150, connections: 2 },
    { id: '5', name: 'Emma Wilson', type: 'contact', x: 200, y: 300, connections: 4 },
    { id: '6', name: 'Design Co', type: 'company', x: 350, y: 350, connections: 3 },
    { id: '7', name: 'John Smith', type: 'contact', x: 150, y: 150, connections: 1 },
    { id: '8', name: 'Acme Inc', type: 'company', x: 450, y: 300, connections: 7 },
  ];

  const connections: Connection[] = [
    { source: '1', target: '2', relationship: 'works_at' },
    { source: '3', target: '4', relationship: 'works_at' },
    { source: '5', target: '6', relationship: 'works_at' },
    { source: '7', target: '8', relationship: 'works_at' },
    { source: '1', target: '3', relationship: 'knows' },
    { source: '1', target: '5', relationship: 'connected' },
    { source: '2', target: '4', relationship: 'partnership' },
    { source: '6', target: '8', relationship: 'client_vendor' },
  ];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Apply zoom
    ctx.save();
    ctx.scale(zoom, zoom);

    // Draw connections
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 2;
    connections.forEach(connection => {
      const sourceNode = nodes.find(n => n.id === connection.source);
      const targetNode = nodes.find(n => n.id === connection.target);
      
      if (sourceNode && targetNode) {
        ctx.beginPath();
        ctx.moveTo(sourceNode.x, sourceNode.y);
        ctx.lineTo(targetNode.x, targetNode.y);
        ctx.stroke();
      }
    });

    // Draw nodes
    nodes.forEach(node => {
      const isCompany = node.type === 'company';
      const radius = isCompany ? 25 : 20;
      
      // Node circle
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI);
      ctx.fillStyle = isCompany ? '#3b82f6' : '#10b981';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.stroke();
      
      // Node label
      ctx.fillStyle = '#1f2937';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(node.name, node.x, node.y + radius + 15);
    });

    ctx.restore();
  }, [zoom]);

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / zoom;
    const y = (event.clientY - rect.top) / zoom;

    // Check if click is on a node
    const clickedNode = nodes.find(node => {
      const distance = Math.sqrt((x - node.x) ** 2 + (y - node.y) ** 2);
      const radius = node.type === 'company' ? 25 : 20;
      return distance <= radius;
    });

    setSelectedNode(clickedNode || null);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1>Network Graph</h1>
          <p className="text-muted-foreground">Visualize relationships between contacts and companies</p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="contacts">Contacts</SelectItem>
              <SelectItem value="companies">Companies</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm">
            <Filter className="mr-2 h-4 w-4" />
            Filters
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Graph Canvas */}
        <div className="lg:col-span-3">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">Knowledge Graph</CardTitle>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setZoom(Math.max(0.5, zoom - 0.1))}
                  >
                    <ZoomOut className="h-4 w-4" />
                  </Button>
                  <span className="text-sm text-muted-foreground">{Math.round(zoom * 100)}%</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setZoom(Math.min(2, zoom + 0.1))}
                  >
                    <ZoomIn className="h-4 w-4" />
                  </Button>
                  <Button variant="outline" size="sm">
                    <Maximize className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="relative bg-gray-50 rounded-lg overflow-hidden">
                <canvas
                  ref={canvasRef}
                  width={700}
                  height={500}
                  className="w-full h-[500px] cursor-pointer"
                  onClick={handleCanvasClick}
                />
                
                {/* Legend */}
                <div className="absolute top-4 left-4 bg-background/90 backdrop-blur-sm rounded-lg p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 bg-emerald-500 rounded-full" />
                    <span className="text-sm">Contacts</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 bg-blue-500 rounded-full" />
                    <span className="text-sm">Companies</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Side Panel */}
        <div className="space-y-4">
          {/* Network Stats */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Network Stats</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Total Nodes</span>
                <Badge variant="outline">{nodes.length}</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Connections</span>
                <Badge variant="outline">{connections.length}</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Contacts</span>
                <Badge variant="outline">{nodes.filter(n => n.type === 'contact').length}</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Companies</span>
                <Badge variant="outline">{nodes.filter(n => n.type === 'company').length}</Badge>
              </div>
            </CardContent>
          </Card>

          {/* Selected Node Details */}
          {selectedNode && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Node Details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <div className="font-medium">{selectedNode.name}</div>
                  <Badge variant="secondary" className="mt-1">
                    {selectedNode.type}
                  </Badge>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Connections</span>
                  <Badge variant="outline">{selectedNode.connections}</Badge>
                </div>
                <Button size="sm" className="w-full">
                  View Details
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Quick Actions */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Quick Actions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <Button variant="outline" size="sm" className="w-full">
                Export Graph
              </Button>
              <Button variant="outline" size="sm" className="w-full">
                Find Shortest Path
              </Button>
              <Button variant="outline" size="sm" className="w-full">
                Analyze Clusters
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}