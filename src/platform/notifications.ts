import { toast } from 'react-toastify'

export const notifications = {
  success: (message: string) => toast.success(message, { toastId: `success:${message}` }),
  error: (message: string) => toast.error(message, { toastId: `error:${message}`, role: 'alert', autoClose: 10000 }),
}
