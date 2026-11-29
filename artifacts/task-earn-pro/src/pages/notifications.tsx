import { useGetNotifications, useMarkNotificationRead, useMarkAllNotificationsRead, getGetNotificationsQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  BriefcaseBusiness,
  CheckCheck,
  Loader2,
  Info,
  ShieldCheck,
  Star,
  TrendingUp,
} from "lucide-react";
import { motion } from "framer-motion";

type NotificationItem = {
  id: number;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
};

const TYPE_ICON: Record<string, React.ReactNode> = {
  level_up: <TrendingUp className="w-4 h-4 text-purple-500" />,
  deposit: <ArrowDownLeft className="w-4 h-4 text-green-600" />,
  withdrawal: <ArrowUpRight className="w-4 h-4 text-yellow-500" />,
  kyc_approved: <ShieldCheck className="w-4 h-4 text-green-600" />,
  kyc_rejected: <AlertCircle className="w-4 h-4 text-red-500" />,
  kyc_resubmit_required: <ShieldCheck className="w-4 h-4 text-amber-600" />,
  task_assigned: <BriefcaseBusiness className="w-4 h-4 text-blue-500" />,
  task_bid_declined: <BriefcaseBusiness className="w-4 h-4 text-muted-foreground" />,
  task_review: <CheckCheck className="w-4 h-4 text-green-500" />,
  bonus: <Star className="w-4 h-4 text-yellow-500" />,
  info: <Info className="w-4 h-4 text-blue-400" />,
  announcement: <AlertCircle className="w-4 h-4 text-primary" />,
  task: <CheckCheck className="w-4 h-4 text-green-500" />,
};

export default function Notifications() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: notifications, isLoading } = useGetNotifications();
  const markReadMutation = useMarkNotificationRead();
  const markAllMutation = useMarkAllNotificationsRead();
  const queryKey = getGetNotificationsQueryKey();

  const unreadCount = notifications?.filter(n => !n.isRead).length ?? 0;

  const handleMarkRead = (id: number) => {
    const current = queryClient.getQueryData<NotificationItem[]>(queryKey);
    if (!current) return;

    queryClient.setQueryData<NotificationItem[]>(queryKey, current.map(n => n.id === id ? { ...n, isRead: true } : n));
    markReadMutation.mutate({ id }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey }),
      onError: () => {
        queryClient.setQueryData<NotificationItem[]>(queryKey, current => current?.map(n => n.id === id ? { ...n, isRead: false } : n));
        void queryClient.invalidateQueries({ queryKey });
        toast({ title: "Could not mark this notification as read", variant: "destructive" });
      },
    });
  };

  const handleMarkAll = () => {
    const current = queryClient.getQueryData<NotificationItem[]>(queryKey);
    if (!current) return;
    const unreadIds = new Set(current.filter(n => !n.isRead).map(n => n.id));

    queryClient.setQueryData<NotificationItem[]>(queryKey, current.map(n => ({ ...n, isRead: true })));
    markAllMutation.mutate(undefined, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey }),
      onError: () => {
        queryClient.setQueryData<NotificationItem[]>(queryKey, current => current?.map(n =>
          unreadIds.has(n.id) ? { ...n, isRead: false } : n,
        ));
        void queryClient.invalidateQueries({ queryKey });
        toast({ title: "Could not mark notifications as read", variant: "destructive" });
      },
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Notifications</h1>
          <p className="text-muted-foreground mt-1">
            {unreadCount > 0 ? `${unreadCount} unread notifications` : "All caught up"}
          </p>
        </div>
        {unreadCount > 0 && (
            <Button variant="outline" onClick={handleMarkAll} disabled={markAllMutation.isPending} data-testid="button-mark-all-read">
              <CheckCheck className="w-4 h-4 mr-2" />Mark all as read
          </Button>
        )}
      </div>

      <Card className="border-border">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Bell className="w-5 h-5" />
            All Notifications
            {unreadCount > 0 && <Badge className="ml-1">{unreadCount}</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
          ) : !notifications || notifications.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Bell className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>No notifications yet</p>
            </div>
          ) : (
            <div className="space-y-1">
              {notifications.map((n, idx) => (
                <motion.div
                  key={n.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.03 }}
                  onClick={() => !n.isRead && handleMarkRead(n.id)}
                  className={`flex items-start gap-3 p-3 rounded-lg cursor-pointer transition-colors ${
                    n.isRead ? "opacity-60 hover:bg-muted/30" : "hover:bg-muted/50 border border-primary/10 bg-primary/5"
                  }`}
                  data-testid={`notification-${n.id}`}
                >
                  <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                    {TYPE_ICON[n.type] ?? <Info className="w-4 h-4 text-muted-foreground" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className={`text-sm font-medium ${!n.isRead ? "text-foreground" : "text-muted-foreground"}`}>{n.title}</p>
                      {!n.isRead && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 shrink-0 px-2 text-xs"
                          disabled={markReadMutation.isPending}
                          aria-label={`Mark "${n.title}" as read`}
                          data-testid={`button-mark-read-${n.id}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            handleMarkRead(n.id);
                          }}
                        >
                          Mark as read
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{n.message}</p>
                    <p className="text-xs text-muted-foreground mt-1">{new Date(n.createdAt).toLocaleString()}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
