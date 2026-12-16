import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-alforsan-webhook-secret'
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Verify shared webhook signature header configured in Edge Function secrets
    const expectedSecret = Deno.env.get('ALFORSAN_WEBHOOK_SECRET');
    const providedSecret = req.headers.get('x-alforsan-webhook-secret');
    if (expectedSecret && providedSecret !== expectedSecret) {
      return new Response(
        JSON.stringify({ error: 'Invalid webhook signature.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const payload = await req.json();
    const {
      paymentId,
      bookingId,
      gatewayReference,
      amountPaidAed,
      eventStatus // 'succeeded' | 'refunded' | 'failed'
    } = payload;

    if (!paymentId && !bookingId) {
      return new Response(
        JSON.stringify({ error: 'paymentId or bookingId is required.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: payment, error: payErr } = await adminClient
      .from('payments')
      .select('*')
      .eq(paymentId ? 'id' : 'booking_id', paymentId || bookingId)
      .single();

    if (payErr || !payment) {
      return new Response(
        JSON.stringify({ error: 'Payment record not found.' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const paidDelta = Number(amountPaidAed || payment.amount_due_aed);

    if (eventStatus === 'succeeded') {
      const nextPaid = Number(payment.amount_paid_aed) + paidDelta;
      const isFullyPaid = nextPaid >= Number(payment.amount_due_aed);

      await adminClient
        .from('payments')
        .update({
          amount_paid_aed: nextPaid,
          status: isFullyPaid ? 'paid' : 'partially_paid',
          updated_at: new Date().toISOString()
        })
        .eq('id', payment.id);

      await adminClient.from('payment_transactions').insert({
        payment_id: payment.id,
        booking_id: payment.booking_id,
        gateway_reference: gatewayReference || `WH-${Date.now()}`,
        transaction_type: isFullyPaid ? 'charge' : 'advance',
        amount_aed: paidDelta,
        currency: 'AED',
        status: 'succeeded',
        raw_metadata: payload
      });

      // Confirm booking if it was awaiting payment
      const { data: booking } = await adminClient
        .from('bookings')
        .select('status, customer_id, booking_reference')
        .eq('id', payment.booking_id)
        .single();

      if (booking && booking.status === 'Awaiting Payment') {
        await adminClient
          .from('bookings')
          .update({ status: 'Confirmed', updated_at: new Date().toISOString() })
          .eq('id', payment.booking_id);
      }

      if (booking?.customer_id) {
        await adminClient.from('notifications').insert({
          user_id: booking.customer_id,
          booking_id: payment.booking_id,
          channel: 'email',
          event_type: 'payment_confirmation',
          recipient: 'customer',
          subject: `Payment Confirmed — ${booking.booking_reference}`,
          message_body: `Received AED ${paidDelta.toFixed(2)} for booking ${booking.booking_reference}.`
        });
      }
    } else if (eventStatus === 'refunded') {
      await adminClient
        .from('payments')
        .update({
          status: 'refunded',
          updated_at: new Date().toISOString()
        })
        .eq('id', payment.id);

      await adminClient.from('payment_transactions').insert({
        payment_id: payment.id,
        booking_id: payment.booking_id,
        gateway_reference: gatewayReference || `REF-${Date.now()}`,
        transaction_type: 'refund',
        amount_aed: paidDelta,
        currency: 'AED',
        status: 'refunded',
        raw_metadata: payload
      });
    }

    return new Response(
      JSON.stringify({ received: true, paymentId: payment.id }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Webhook processing failed.';
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});