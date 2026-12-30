import React, { useState, useEffect } from 'react';
import { InboxItem } from '@/types/inbox';
import { InboxItemCard } from '@/components/InboxItemCard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Inbox as InboxIcon, Mail, MessageSquare, Search, Filter, RefreshCw } from 'lucide-react';
import { useBubbleStore } from '@/stores/bubbleStore';
import { inboxClassifier } from '@/services/inboxClassifier';
import { toast } from 'sonner';
import { Bubble } from '@/types/bubble';

export default function Inbox() {
  const [inboxItems, setInboxItems] = useState<InboxItem[]>([]);
  const [filteredItems, setFilteredItems] = useState<InboxItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'email' | 'sms'>('all');
  const [undoQueue, setUndoQueue] = useState<{ bubble: Bubble; item: InboxItem; timeout: NodeJS.Timeout }[]>([]);
  
  const { addBubble, deleteBubble } = useBubbleStore();

  // Nothing can deliver mail or messages here yet, so the list starts empty and stays honest.
  useEffect(() => { void inboxClassifier.initialize(); }, []);

  useEffect(() => {
    let filtered = inboxItems.filter(item => !item.processed);
    
    if (searchQuery) {
      filtered = filtered.filter(item => 
        item.snippet.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.subject?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.sender.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }
    
    if (sourceFilter !== 'all') {
      filtered = filtered.filter(item => item.source === sourceFilter);
    }
    
    setFilteredItems(filtered);
  }, [inboxItems, searchQuery, sourceFilter]);

  const handleCommit = async (
    item: InboxItem, 
    finalType: string, 
    finalHorizon?: string, 
    finalTags?: string[]
  ) => {
    // Learn from corrections if user changed the suggestion
    if (finalType !== item.suggestedType || 
        finalHorizon !== item.suggestedHorizon || 
        JSON.stringify(finalTags) !== JSON.stringify(item.suggestedTags)) {
      await inboxClassifier.learnFromCorrection(
        {
          type: item.suggestedType,
          horizon: item.suggestedHorizon,
          tags: item.suggestedTags
        },
        {
          type: finalType,
          horizon: finalHorizon,
          tags: finalTags || []
        },
        `${item.subject || ''} ${item.snippet}`
      );
    }

    // Create bubble
    const bubble: Bubble = {
      id: `inbox-${item.id}-${Date.now()}`,
      type: finalType as any,
      content: item.fullContent,
      tags: (finalTags || []).map(tag => ({ id: tag, name: tag, label: tag, color: '#666666' })),
      x: Math.random() * 400 + 100,
      y: Math.random() * 400 + 100,
      size: 40,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      metadata: {
        source: 'inbox',
        originalSender: item.sender,
        receivedAt: item.receivedAt.toISOString(),
        inboxSource: item.source
      }
    };

    if (finalHorizon) {
      (bubble as any).horizon = finalHorizon;
    }

    addBubble(bubble);

    // Mark as processed
    setInboxItems(prev => prev.map(i => 
      i.id === item.id ? { ...i, processed: true, committedAt: new Date() } : i
    ));

    // Set up undo with 1-minute timeout
    const timeout = setTimeout(() => {
      setUndoQueue(prev => prev.filter(u => u.item.id !== item.id));
    }, 60000); // 1 minute

    setUndoQueue(prev => [...prev, { bubble, item, timeout }]);

    toast.success(`Added "${item.subject || item.snippet.slice(0, 30)}..." to bubbles`, {
      action: {
        label: 'Undo',
        onClick: () => handleUndo(item.id)
      }
    });
  };

  const handleUndo = (itemId: string) => {
    const undoItem = undoQueue.find(u => u.item.id === itemId);
    if (!undoItem) return;

    // Remove bubble
    deleteBubble(undoItem.bubble.id);

    // Restore to inbox
    setInboxItems(prev => prev.map(i => 
      i.id === itemId ? { ...i, processed: false, committedAt: undefined } : i
    ));

    // Clear timeout and remove from undo queue
    clearTimeout(undoItem.timeout);
    setUndoQueue(prev => prev.filter(u => u.item.id !== itemId));

    toast.success('Restored item to inbox');
  };

  const handleDiscard = (itemId: string) => {
    setInboxItems(prev => prev.map(i => 
      i.id === itemId ? { ...i, processed: true } : i
    ));
    toast.success('Item discarded');
  };

  const unprocessedCount = inboxItems.filter(item => !item.processed).length;

  return (
    <ScrollArea className="h-full">
      <div className="max-w-4xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <InboxIcon className="h-8 w-8 text-primary" />
            <div>
              <h1 className="text-3xl font-bold text-foreground">Inbox</h1>
              <p className="text-sm text-muted-foreground">
                Review and classify forwarded emails and messages
              </p>
            </div>
          </div>
          <Badge variant="secondary" className="text-lg px-3 py-1">
            {unprocessedCount} items
          </Badge>
        </div>

        {unprocessedCount === 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-5 w-5" />
                Nothing here yet
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Mail and messages can’t reach Mind Manual yet. When they can, they’ll wait here for you to look over first.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Filters */}
        {unprocessedCount > 0 && (
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search messages..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={sourceFilter} onValueChange={(value: any) => setSourceFilter(value)}>
              <SelectTrigger className="w-full sm:w-48">
                <Filter className="h-4 w-4 mr-2" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sources</SelectItem>
                <SelectItem value="email">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4" />
                    Email only
                  </div>
                </SelectItem>
                <SelectItem value="sms">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="h-4 w-4" />
                    SMS only
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {/* Items */}
        <div className="space-y-4">
          {filteredItems.map(item => (
            <InboxItemCard
              key={item.id}
              item={item}
              onCommit={handleCommit}
              onDiscard={handleDiscard}
            />
          ))}
        </div>

        {filteredItems.length === 0 && unprocessedCount > 0 && (
          <Card>
            <CardContent className="py-8 text-center">
              <p className="text-muted-foreground">No items match your current filters.</p>
            </CardContent>
          </Card>
        )}
      </div>
    </ScrollArea>
  );
}