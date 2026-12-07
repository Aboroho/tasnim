'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { OrderForm } from '@/components/order-form';
import { Button, PageHeader } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';

export default function NewOrderPage() {
  const { can } = useAuth();

  if (!can('order.create')) {
    return <p className="text-sm text-muted-foreground">You do not have permission to create orders.</p>;
  }

  return (
    <div>
      <PageHeader
        title="New order"
        subtitle="Facebook, website, WhatsApp, phone or walk-in sale"
        actions={
          <Link href="/orders">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" /> Back to orders
            </Button>
          </Link>
        }
      />
      <OrderForm />
    </div>
  );
}
