// Toast gateway (HOUP-867). Web screens show toasts through this file, never
// by importing the toast library, so a swap changes this file and the one
// <Toaster> mount (errors-gateway.test.ts holds the rule).
export { toast } from "sonner";
