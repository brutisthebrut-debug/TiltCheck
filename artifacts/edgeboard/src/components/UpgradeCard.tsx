import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Sparkles } from "lucide-react"

/**
 * The one upgrade surface, dropped wherever a Pro feature would render.
 * Checkout is deliberately disabled until the charging gate clears:
 * production Clerk, Whop plan matching approved founding pricing,
 * refund terms, and P0 trust proof. No price is shown and no checkout
 * session can be started from here; the server enforces the same gate
 * on POST /billing/checkout. Re-enabling requires flipping both.
 */
export function UpgradeCard({ feature, compact = false }: { feature: string; compact?: boolean }) {
  return (
    <Card className="border-primary/40 bg-primary/5 glow-primary" data-testid="card-upgrade-pro">
      <CardContent
        className={
          compact
            ? "flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between"
            : "flex flex-col items-center gap-4 py-10 text-center"
        }
      >
        <div className={compact ? "flex items-start gap-3 min-w-0" : "flex flex-col items-center gap-3"}>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15">
            <Sparkles className="h-5 w-5 text-primary drop-shadow-[0_0_8px_hsl(var(--primary)/0.6)]" />
          </div>
          <div className={compact ? "min-w-0" : "max-w-md"}>
            <div className="font-semibold text-primary text-glow-primary">TiltCheck Pro</div>
            <p className="mt-1 text-sm text-muted-foreground">
              {feature} is part of the planned Pro insight layer. Founding pricing opens
              only after beta proof, production sign-in, and refund terms are ready.
              No charge today.
            </p>
          </div>
        </div>
        <Button disabled data-testid="button-upgrade-pro" className="shrink-0">
          Pro not open yet
        </Button>
      </CardContent>
    </Card>
  )
}
