/**
 * What was added and what was finished, day by day. It shows only what is saved, and never guesses a mood.
 */

import React, { useState, useMemo } from 'react';
import { useBubbleStore } from '@/stores/bubbleStore';
import { Bubble } from '@/types/bubble';
import { BubbleDetail } from '@/components/BubbleDetail';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Search, FileDown, Play, MoreVertical } from 'lucide-react';
import { 
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import { ttsService } from '@/services/tts';

interface DaySummary { date: string; finished: string[]; added: string[] }

const firstLine = (bubble: Bubble) => (bubble.content ?? '').split('\n')[0].trim() || 'Untitled';
/** When something was finished. Older tasks only know when they last changed. */
const finishedAt = (bubble: Bubble) => (bubble.metadata as { garden?: { doneAt?: number } } | undefined)?.garden?.doneAt ?? bubble.updatedAt;

export const Timeline2: React.FC = () => {
  const { bubbles, isLoading } = useBubbleStore();
  const [selectedBubble, setSelectedBubble] = useState<Bubble | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [activeTab, setActiveTab] = useState('week');

  // Only what is saved: what was added and what was finished, day by day.
  const week = useMemo((): DaySummary[] => Array.from({ length: 7 }, (_, back) => {
    const day = new Date();
    day.setDate(day.getDate() - back);
    const on = (at: number) => new Date(at).toDateString() === day.toDateString();
    return {
      date: day.toDateString(),
      finished: bubbles.filter((b) => b.completed && on(finishedAt(b))).map(firstLine),
      added: bubbles.filter((b) => on(b.createdAt)).map(firstLine),
    };
  }), [bubbles]);

  const filteredBubbles = useMemo(() => {
    let filtered = [...bubbles];

    if (searchTerm) {
      filtered = filtered.filter(bubble =>
        bubble.content?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        bubble.tags.some(tag => tag.name.toLowerCase().includes(searchTerm.toLowerCase()))
      );
    }

    if (filterType !== 'all') {
      filtered = filtered.filter(bubble => bubble.type === filterType);
    }

    if (selectedDate) {
      filtered = filtered.filter(bubble => {
        const bubbleDate = new Date(bubble.createdAt).toDateString();
        const filterDate = new Date(selectedDate).toDateString();
        return bubbleDate === filterDate;
      });
    }

    return filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [bubbles, searchTerm, filterType, selectedDate]);

  const groupedBubbles = useMemo(() => {
    const groups: { [date: string]: Bubble[] } = {};
    
    filteredBubbles.forEach(bubble => {
      const date = new Date(bubble.createdAt).toDateString();
      if (!groups[date]) groups[date] = [];
      groups[date].push(bubble);
    });
    
    return groups;
  }, [filteredBubbles]);

  const handleExportData = async () => {
    const dataToExport = {
      bubbles: filteredBubbles,
      exportedAt: new Date().toISOString()
    };
    
    const blob = new Blob([JSON.stringify(dataToExport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `timeline-export-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePlayBubble = async (bubble: Bubble) => {
    if (bubble.content) {
      await ttsService.speak(bubble.content);
    }
  };

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatDateHeader = (dateString: string) => {
    const date = new Date(dateString);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  };

  const typeColors = {
    task: 'bg-primary/10 text-primary border-primary/20',
    thought: 'bg-secondary/10 text-secondary-foreground border-secondary/20',
    memory: 'bg-accent/10 text-accent-foreground border-accent/20',
    mood: 'bg-destructive/10 text-destructive border-destructive/20',
    reminder: 'bg-warning/10 text-warning-foreground border-warning/20',
    photo: 'bg-success/10 text-success-foreground border-success/20',
    event: 'bg-info/10 text-info-foreground border-info/20'
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-4xl font-bold text-foreground mb-2">Timeline</h1>
            <p className="text-muted-foreground">What you added and what you finished</p>
          </div>
          <Button onClick={handleExportData} variant="outline" className="gap-2">
            <FileDown className="h-4 w-4" />
            Export
          </Button>
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="week">Past 7 days</TabsTrigger>
            <TabsTrigger value="list">Everything</TabsTrigger>
          </TabsList>
          
          <TabsContent value="week" className="space-y-6">
            {week.map((day) => (
              <Card key={day.date} className="p-4">
                <h2 className="font-medium">{formatDateHeader(day.date)}</h2>
                {day.finished.length + day.added.length === 0 && <p className="mt-1 text-sm text-muted-foreground">Nothing saved this day.</p>}
                {([['Finished', day.finished], ['Added', day.added]] as const).map(([name, titles]) => titles.length > 0 && (
                  <div key={name} className="mt-3">
                    <h3 className="text-sm font-medium">{name}</h3>
                    <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
                      {titles.slice(0, 8).map((title, i) => <li key={i} className="truncate">{title}</li>)}
                      {titles.length > 8 && <li>And {titles.length - 8} more</li>}
                    </ul>
                  </div>
                ))}
              </Card>
            ))}
          </TabsContent>
          
          <TabsContent value="list" className="space-y-6">
            {/* Search and Filters */}
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                <Input
                  placeholder="Search your timeline..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              
              <div className="flex gap-2">
                {['all', 'task', 'thought', 'memory', 'mood'].map((type) => (
                  <Button
                    key={type}
                    variant={filterType === type ? "default" : "outline"}
                    size="sm"
                    onClick={() => setFilterType(type)}
                    className="capitalize"
                  >
                    {type}
                  </Button>
                ))}
              </div>
              
              <Input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-auto"
              />
            </div>

            {/* Timeline Content */}
            <div className="space-y-8">
              {Object.entries(groupedBubbles).map(([date, dayBubbles]) => (
                <div key={date} className="space-y-4">
                  <h2 className="text-xl font-semibold sticky top-0 bg-background/80 backdrop-blur py-2">
                    {formatDateHeader(date)}
                  </h2>
                  <div className="space-y-3">
                    {dayBubbles.map((bubble) => (
                      <Card key={bubble.id} className="overflow-hidden hover:shadow-md transition-shadow">
                        <CardContent className="p-4">
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-2">
                                <Badge className={typeColors[bubble.type as keyof typeof typeColors] || typeColors.task}>
                                  {bubble.type}
                                </Badge>
                                <span className="text-sm text-muted-foreground">
                                  {formatTime(bubble.createdAt)}
                                </span>
                              </div>
                              
                              <p className="text-sm text-foreground mb-3 line-clamp-3">
                                {bubble.content}
                              </p>
                              
                              {bubble.tags.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {bubble.tags.map((tag) => (
                                    <Badge key={tag.id} variant="secondary" className="text-xs">
                                      {tag.emoji && `${tag.emoji} `}{tag.name}
                                    </Badge>
                                  ))}
                                </div>
                              )}
                            </div>
                            
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => setSelectedBubble(bubble)}>
                                  View Details
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handlePlayBubble(bubble)}>
                                  <Play className="h-4 w-4 mr-2" />
                                  Play Audio
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              ))}
              
              {filteredBubbles.length === 0 && (
                <div className="text-center py-12">
                  <p className="text-muted-foreground">No bubbles found matching your criteria.</p>
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>

        {/* Bubble Detail Modal */}
        {selectedBubble && (
          <BubbleDetail
            bubble={selectedBubble}
            isOpen={true}
            onClose={() => setSelectedBubble(null)}
          />
        )}
      </div>
    </div>
  );
};