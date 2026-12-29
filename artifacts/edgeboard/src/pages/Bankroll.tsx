import { useUser } from "@/contexts/UserContext"
import { useGetBankroll, listTransactions, useGetBankrollHistory, getGetBankrollQueryKey, getListTransactionsQueryKey, getGetBankrollHistoryQueryKey, useCreateTransaction, useUpdateUser, exportTransactionsCsv } from "@workspace/api-client-react"
import { useState, useMemo } from "react"
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts"
import { useQueryClient, useInfiniteQuery } from "@tanstack/react-query"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { formatCurrency, formatDate } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Wallet, ArrowUpRight, ArrowDownRight, Activity, Pencil } from "lucide-react"
import { ExportCsvButton } from "@/components/ExportCsvButton"
import { QueryErrorCard } from "@/components/QueryErrorCard"

const TX_PAGE_SIZE = 20

export default function Bankroll() {
  const { activeUser, refreshUser } = useUser()
  // Demo profit de-emphasis: the fictional demo shows a decision ledger,
  // counts, pace, and sample size only. Balances, deposits, withdrawals, and
  // ledger amounts stay owner-only, and every demo card carries its
  // fictional label inside the card.
  const demo = typeof window !== "undefined" && (window.location.pathname === "/demo" || window.location.pathname.startsWith("/demo/"))
  const fictionalLabel = demo ? (
    <p className="text-[11px] font-semibold uppercase tracking-wide text-primary" data-testid="text-demo-bankroll-fictional">
      Fictional demo data. Process first, amounts hidden.
    </p>
  ) : null
  const queryClient = useQueryClient()
  const [isOpen, setIsOpen] = useState(false)
  const [isEditBankrollOpen, setIsEditBankrollOpen] = useState(false)
  const [amount, setAmount] = useState("")
  const [type, setType] = useState<"deposit" | "withdraw" | "adjustment">("deposit")
  const [note, setNote] = useState("")
  const [newStartingBankroll, setNewStartingBankroll] = useState("")

  const { data: bankroll, isLoading: isBankrollLoading, isError: isBankrollError, refetch: refetchBankroll, isRefetching: isBankrollRefetching } = useGetBankroll(
    { userId: activeUser?.id },
    { query: { enabled: !!activeUser?.id, queryKey: getGetBankrollQueryKey({ userId: activeUser?.id }) } }
  )

  const {
    data: txData,
    isLoading: isTxLoading,
    isError: isTxError,
    refetch: refetchTx,
    isRefetching: isTxRefetching,
    fetchNextPage: fetchNextTxPage,
    hasNextPage: hasNextTxPage,
    isFetchingNextPage: isFetchingNextTxPage,
  } = useInfiniteQuery({
    queryKey: [...getListTransactionsQueryKey({ userId: activeUser?.id }), "infinite"],
    queryFn: ({ pageParam }) => listTransactions({ userId: activeUser?.id, limit: TX_PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length === TX_PAGE_SIZE
        ? allPages.reduce((n, p) => n + p.length, 0)
        : undefined,
    enabled: !!activeUser?.id,
  })

  const transactions = useMemo(() => txData?.pages.flat() ?? [], [txData])

  // Demo process counts describe the ledger entries actually shown, never a
  // balance and never a total the page has not loaded.
  const settledShown = transactions.filter((tx) => tx.type.startsWith("bet_")).length
  const balanceMovesShown = transactions.length - settledShown

  const { data: history } = useGetBankrollHistory(
    { userId: activeUser?.id },
    { query: { enabled: !!activeUser?.id, queryKey: getGetBankrollHistoryQueryKey({ userId: activeUser?.id }) } }
  )

  const createTx = useCreateTransaction()
  const updateUser = useUpdateUser()

  const handleTransaction = (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeUser || !amount || isNaN(Number(amount))) return

    createTx.mutate({
      data: {
        userId: activeUser.id,
        type,
        amount: Number(amount),
        note: note || undefined
      }
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetBankrollQueryKey({ userId: activeUser.id }) })
        queryClient.invalidateQueries({ queryKey: getListTransactionsQueryKey({ userId: activeUser.id }) })
        queryClient.invalidateQueries({ queryKey: getGetBankrollHistoryQueryKey({ userId: activeUser.id }) })
        setIsOpen(false)
        setAmount("")
        setNote("")
        setType("deposit")
      }
    })
  }

  const handleEditStartingBankroll = (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeUser || !newStartingBankroll || isNaN(Number(newStartingBankroll))) return
    updateUser.mutate(
      { id: activeUser.id, data: { startingBankroll: Number(newStartingBankroll) } },
      {
        onSuccess: () => {
          refreshUser()
          queryClient.invalidateQueries({ queryKey: getGetBankrollQueryKey({ userId: activeUser.id }) })
          setIsEditBankrollOpen(false)
          setNewStartingBankroll("")
        },
      },
    )
  }

  const isLoading = isBankrollLoading || isTxLoading
  const isError = isBankrollError || isTxError
  const isRetrying = isBankrollRefetching || isTxRefetching
  const retry = () => {
    if (isBankrollError) refetchBankroll()
    if (isTxError) refetchTx()
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold tracking-tight">{demo ? "Decision Ledger" : "Bankroll"}</h1>
        <QueryErrorCard
          title={demo ? "The fictional ledger didn't load." : "Your bankroll didn't load."}
          message={demo ? "Fictional demo data. Process first, amounts hidden. Not a bad beat — just a connection problem. The fictional tape is exactly where you left it." : "Not a bad beat — just a connection problem. Your money is exactly where you left it."}
          onRetry={retry}
          isRetrying={isRetrying}
          testId="card-bankroll-error"
        />
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold tracking-tight">{demo ? "Decision Ledger" : "Bankroll"}</h1>
        <Card className="animate-pulse bg-muted/50 h-48" data-testid="card-bankroll-loading-1">
          <CardContent className="p-4">{fictionalLabel}</CardContent>
        </Card>
        <Card className="animate-pulse bg-muted/50 h-96" data-testid="card-bankroll-loading-2">
          <CardContent className="p-4">{fictionalLabel}</CardContent>
        </Card>
      </div>
    )
  }

  if (!bankroll) return null

  return (
    <div className="space-y-8 animate-in fade-in-50 duration-500">
      <div className="flex justify-between items-start gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{demo ? "Decision Ledger" : "Bankroll"}</h1>
          <p className="text-muted-foreground mt-1">{demo ? "Fictional demo data. Decisions graded and ledger pace, amounts hidden." : "Manage your funds and track cash flow."}</p>
        </div>

        {!demo && (
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <ExportCsvButton fetchCsv={exportTransactionsCsv} filenameStem="bankroll" testId="button-export-bankroll-csv" />
          {/* Edit starting bankroll */}
          <Dialog open={isEditBankrollOpen} onOpenChange={setIsEditBankrollOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" onClick={() => setNewStartingBankroll(String(bankroll.startingBalance))}>
                <Pencil className="h-3.5 w-3.5 mr-1.5" />
                Edit Start
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Edit Starting Bankroll</DialogTitle>
                <DialogDescription>
                  Update your initial bankroll amount. This recalculates your net P/L and ROI baseline.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleEditStartingBankroll} className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Starting Bankroll ($)</Label>
                  <Input 
                    type="number" 
                    step="0.01" 
                    min="0.01"
                    value={newStartingBankroll} 
                    onChange={(e) => setNewStartingBankroll(e.target.value)}
                    placeholder={String(bankroll.startingBalance)}
                    required
                  />
                  <p className="text-xs text-muted-foreground">Current: {formatCurrency(bankroll.startingBalance)}</p>
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setIsEditBankrollOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={updateUser.isPending}>
                    {updateUser.isPending ? "Saving..." : "Save"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          {/* Add transaction */}
          <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
              <Button>Update Balance</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Update Bankroll</DialogTitle>
                <DialogDescription>
                  Record a deposit, withdrawal, or manual adjustment.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleTransaction} className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Transaction Type</Label>
                  <Select value={type} onValueChange={(val: any) => setType(val)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="deposit">Deposit</SelectItem>
                      <SelectItem value="withdraw">Withdraw</SelectItem>
                      <SelectItem value="adjustment">Manual Adjustment</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Amount ($)</Label>
                  <Input 
                    type="number" 
                    step="0.01" 
                    min="0.01" 
                    value={amount} 
                    onChange={(e) => setAmount(e.target.value)} 
                    placeholder="100.00"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>Note (Optional)</Label>
                  <Input 
                    value={note} 
                    onChange={(e) => setNote(e.target.value)} 
                    placeholder="e.g. Weekly reload"
                  />
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={createTx.isPending}>
                    {createTx.isPending ? "Processing..." : "Confirm"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
        )}
      </div>

      {demo ? (
        <div className="grid gap-6 md:grid-cols-3" data-testid="card-demo-ledger-process">
          <Card className="md:col-span-2 bg-card border-primary/20 bg-primary/5" data-testid="card-demo-ledger-process-card">
            <CardContent className="p-8 space-y-4">
              <div>
                <div className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-2">
                  <Activity className="h-4 w-4" /> Decisions settled (fictional)
                </div>
                <div className="text-5xl md:text-6xl font-bold font-mono text-primary">{settledShown}</div>
                <p className="text-sm text-muted-foreground mt-2">
                  {settledShown} of {transactions.length} ledger entries shown are settled decisions. A pass counts the same as a play in the recap sample; passes are not ledger entries, so this shown-ledger count is not a calibration sample.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-x-8 gap-y-6">
                <div>
                  <div className="text-xs text-primary/80 uppercase tracking-wider mb-1 font-bold">Ledger entries shown (fictional)</div>
                  <div className="text-xl font-mono font-bold text-foreground">{transactions.length}</div>
                </div>
                <div>
                  <div className="text-xs text-primary/80 uppercase tracking-wider mb-1 font-bold">Other ledger moves recorded (fictional)</div>
                  <div className="text-xl font-mono font-bold text-foreground">{balanceMovesShown}</div>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Shown-ledger denominator n={transactions.length} entries shown ({settledShown} settled + {balanceMovesShown} other moves = {transactions.length}). Counts describe the entries shown only, older unloaded entries are not folded in, and no rate is read from this denominator.
              </p>
              {fictionalLabel}
            </CardContent>
          </Card>
        </div>
      ) : (
      <div className="grid gap-6 md:grid-cols-3">
        <Card className="md:col-span-2 bg-card border-primary/20 bg-primary/5">
          <CardContent className="p-8">
            <div className="flex flex-col md:flex-row justify-between items-center gap-8">
              <div className="text-center md:text-left">
                <div className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-2 flex items-center justify-center md:justify-start gap-2">
                  <Wallet className="h-4 w-4" /> Current Balance
                </div>
                <div className="text-5xl md:text-6xl font-bold font-mono text-primary">
                  {formatCurrency(bankroll.currentBalance)}
                </div>
                <div className="mt-4 inline-flex items-center gap-2 text-sm font-medium px-3 py-1.5 rounded-full bg-background border border-border/80 shadow-inner">
                  <span>Net P/L:</span>
                  <span className={bankroll.netProfitLoss > 0 ? "text-chart-1 font-bold text-glow-success" : bankroll.netProfitLoss < 0 ? "text-chart-2 font-bold text-glow-destructive" : ""}>
                    {bankroll.netProfitLoss > 0 ? '+' : ''}{formatCurrency(bankroll.netProfitLoss)}
                  </span>
                </div>
              </div>
              
              <div className="w-full md:w-px md:h-32 bg-primary/20"></div>
              
              <div className="grid grid-cols-2 gap-x-8 gap-y-6 text-center md:text-left w-full md:w-auto">
                <div>
                  <div className="text-xs text-primary/80 uppercase tracking-wider mb-1 flex items-center justify-center md:justify-start gap-1 font-bold">
                    Starting Balance
                    <button 
                      onClick={() => { setNewStartingBankroll(String(bankroll.startingBalance)); setIsEditBankrollOpen(true) }}
                      className="text-primary/50 hover:text-primary transition-colors ml-1"
                      title="Edit starting bankroll"
                      aria-label="Edit starting bankroll"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="text-xl font-mono font-bold text-foreground">{formatCurrency(bankroll.startingBalance)}</div>
                </div>
                <div>
                  <div className="text-xs text-primary/80 uppercase tracking-wider mb-1 font-bold">Total ROI</div>
                  <div className={`text-xl font-mono font-bold ${bankroll.roi > 0 ? 'text-chart-1' : bankroll.roi < 0 ? 'text-chart-2' : 'text-foreground'}`}>
                    {bankroll.roi > 0 ? '+' : ''}{bankroll.roi.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-primary/80 uppercase tracking-wider mb-1 flex items-center justify-center md:justify-start gap-1 font-bold"><ArrowUpRight className="h-3 w-3 text-chart-1"/> Deposited</div>
                  <div className="text-lg font-mono font-bold text-foreground">{formatCurrency(bankroll.totalDeposited)}</div>
                </div>
                <div>
                  <div className="text-xs text-primary/80 uppercase tracking-wider mb-1 flex items-center justify-center md:justify-start gap-1 font-bold"><ArrowDownRight className="h-3 w-3 text-chart-2"/> Withdrawn</div>
                  <div className="text-lg font-mono font-bold text-foreground">{formatCurrency(bankroll.totalWithdrawn)}</div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      )}

      {history && history.points.length > 1 && (
        <Card className="bg-card" data-testid="card-bankroll-trend">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" /> {demo ? "Decision Pace Over Time (fictional)" : "Balance Over Time"}
            </CardTitle>
            <CardDescription>
              {demo
                ? `Settled decisions accumulating across the fictional ledger: ${history.points.filter((p) => p.type.startsWith("bet_")).length} settled among ${history.points.length} history points (the starting point and other ledger moves are points too, not settled decisions). Pace, not a balance.`
                : bankroll.netProfitLoss >= 0
                  ? "The line only counts when it's still up at the end."
                  : "Every dip has a story. Most of yours are in the ledger below."}
            </CardDescription>
            {fictionalLabel}
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {(() => {
                  let settledSoFar = 0
                  const data = history.points.map((p) => {
                    if (p.type.startsWith("bet_")) settledSoFar += 1
                    const t = new Date(p.date).getTime()
                    // Demo chart data carries no balance or amount fields at all.
                    return demo ? { t, settledSoFar } : { ...p, t, settledSoFar }
                  })
                  const t0 = data[0].t
                  const t1 = data[data.length - 1].t
                  const tickCount = 5
                  const ticks =
                    t1 > t0
                      ? Array.from({ length: tickCount }, (_, i) => t0 + ((t1 - t0) * i) / (tickCount - 1))
                      : [t0]
                  return (
                <AreaChart
                  data={data}
                  margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="bankrollFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="t"
                    type="number"
                    domain={["dataMin", "dataMax"]}
                    scale="time"
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                    ticks={ticks}
                    tickFormatter={(t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  />
                  <YAxis
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                    width={70}
                    domain={demo ? [0, "dataMax"] : ["auto", "auto"]}
                    tickFormatter={(v: number) => `${v.toLocaleString()}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--popover))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: 8,
                      fontFamily: "inherit",
                      fontSize: 12,
                    }}
                    labelFormatter={(t: number) =>
                      new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
                    }
                    formatter={(value: number) => demo ? [`${value}`, "Settled decisions (fictional)"] : [formatCurrency(value), "Balance"]}
                  />
                  <Area
                    type="stepAfter"
                    dataKey={demo ? "settledSoFar" : "balance"}
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    fill="url(#bankrollFill)"
                    dot={false}
                    activeDot={{ r: 4, stroke: "hsl(var(--primary))", strokeWidth: 2, fill: "hsl(var(--background))" }}
                  />
                </AreaChart>
                  )
                })()}
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="bg-card" data-testid="card-bankroll-ledger">
        <CardHeader>
          <CardTitle>{demo ? "Ledger History (fictional)" : "Transaction History"}</CardTitle>
          <CardDescription>{demo ? "Recent fictional decisions and other ledger moves, amounts hidden" : "Recent changes to your bankroll"}</CardDescription>
          {fictionalLabel}
        </CardHeader>
        <CardContent>
          {transactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-4 text-center border-2 border-dashed rounded-md">
              <div className="h-14 w-14 rounded-full bg-muted flex items-center justify-center">
                <Wallet className="h-7 w-7 text-muted-foreground" />
              </div>
              <div>
                <h3 className="font-semibold">{demo ? "No fictional entries yet" : "No money moves yet"}</h3>
                <p className="text-muted-foreground text-sm mt-1 max-w-sm">
                  {demo ? "Settled decisions and other ledger moves will show up here by generic type and date, amounts hidden." : "Deposits, withdrawals, and settled bets will show up here with a running balance."}
                </p>
                {fictionalLabel}
              </div>
              {!demo && (
              <Button variant="outline" size="sm" onClick={() => setIsOpen(true)} data-testid="button-empty-add-funds">
                Record a deposit
              </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {transactions.map((tx) => {
                const isPositive = (
                  tx.type === 'deposit' ||
                  tx.type === 'bet_win' ||
                  tx.type === 'bet_push' ||
                  tx.type === 'bet_void' ||
                  (tx.type === 'adjustment' && Number(tx.amount) >= 0)
                );
                
                return (
                  <div key={tx.id} className="flex items-center justify-between py-3 border-b last:border-0 last:pb-0">
                    <div className="flex items-center gap-4">
                      <div className={`h-10 w-10 rounded-full flex items-center justify-center ${
                        demo ? 'bg-primary/10 text-primary ring-1 ring-primary/30' :
                        tx.type === 'deposit' ? 'bg-chart-1/10 text-chart-1 ring-1 ring-chart-1/30' :
                        tx.type === 'withdraw' ? 'bg-chart-2/10 text-chart-2 ring-1 ring-chart-2/30' :
                        tx.type === 'bet_win' ? 'bg-primary/10 text-primary ring-1 ring-primary/30' :
                        tx.type === 'bet_loss' ? 'bg-muted text-muted-foreground' :
                        tx.type === 'bet_void' ? 'bg-chart-3/10 text-chart-3 ring-1 ring-chart-3/30' :
                        'bg-chart-3/10 text-chart-3 ring-1 ring-chart-3/30'
                      }`}>
                        {demo ? <Activity className="h-5 w-5" /> :
                         tx.type === 'deposit' ? <ArrowUpRight className="h-5 w-5" /> :
                         tx.type === 'withdraw' ? <ArrowDownRight className="h-5 w-5" /> :
                         <Activity className="h-5 w-5" />}
                      </div>
                      <div>
                        <div className="font-medium flex items-center gap-2">
                          {demo
                            ? tx.type.startsWith('bet_') ? 'Settled decision (fictional)' : 'Ledger move (fictional)'
                            : tx.type.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
                          {!demo && tx.referenceType && (
                            <Badge variant="outline" className="text-[10px] h-5 px-1">{tx.referenceType}</Badge>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground flex gap-2">
                          <span>{formatDate(tx.createdAt)}</span>
                          {!demo && tx.note && <span>· {tx.note}</span>}
                          {demo && <span>· fictional entry, amount hidden</span>}
                        </div>
                      </div>
                    </div>
                    {!demo && (
                    <div className="text-right">
                      <div className={`font-mono font-bold ${isPositive ? 'text-chart-1 text-glow-success' : 'text-chart-2 text-glow-destructive'}`}>
                        {isPositive ? '+' : tx.type === 'withdraw' || tx.type === 'bet_loss' ? '-' : ''}
                        {formatCurrency(Math.abs(Number(tx.amount)))}
                      </div>
                      <div className="text-xs text-muted-foreground font-mono">
                        Bal: {formatCurrency(tx.balanceAfter)}
                      </div>
                    </div>
                    )}
                  </div>
                )
              })}
              {hasNextTxPage && (
                <div className="flex justify-center pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => fetchNextTxPage()}
                    disabled={isFetchingNextTxPage}
                    data-testid="button-load-more-transactions"
                  >
                    {isFetchingNextTxPage ? "Loading…" : "Load more"}
                  </Button>
                </div>
              )}
              {!hasNextTxPage && (txData?.pages.length ?? 0) > 1 && (
                <p className="text-center text-xs text-muted-foreground pt-2">{demo ? "That's the whole fictional ledger shown." : "That's the whole ledger."}</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
