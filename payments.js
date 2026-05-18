// payments.js — Wallet and payment tracking helpers

async function fetchWallet(user_id){
  try{
    const r = await sbTable('users').select('wallet_balance').eq('id', user_id).single();
    return r?.wallet_balance || 0;
  }catch(e){ return 0; }
}

async function addMoney(user_id, amount, method='wallet_recharge'){
  // insert wallet transaction and update user wallet balance (best done server-side)
  const tx = { user_id, type:'credit', amount, method, created_at:new Date().toISOString() };
  await DB.table('wallet_transactions').insert(tx);
  // optimistic update of user balance
  try{ await sbTable('users').update({ wallet_balance: (await fetchWallet(user_id)) + amount }).eq('id', user_id); }catch(e){}
  return tx;
}

async function chargeForBooking(booking_id, user_id, amount){
  // create payment record; debit wallet if balance available
  const bal = await fetchWallet(user_id);
  const payment = { booking_id, user_id, amount, status: bal>=amount ? 'completed' : 'pending', created_at:new Date().toISOString() };
  await DB.table('payments').insert(payment);
  if (bal>=amount){
    // debit wallet
    await sbTable('users').update({ wallet_balance: bal-amount }).eq('id', user_id);
    await DB.table('wallet_transactions').insert({ user_id, type:'debit', amount, method:'booking_payment', created_at:new Date().toISOString() });
  }
  return payment;
}

window.Payments = { fetchWallet, addMoney, chargeForBooking };
