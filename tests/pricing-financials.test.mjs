import test from 'node:test';import assert from 'node:assert/strict';
import{finalPrice}from'../src/domain/pricing.ts';
import{financials}from'../src/domain/financials.ts';
import{saleSchema}from'../src/server/commerce/rules.ts';
test('fixed discounts clamp at zero and POS/storefront share the same rounded price',()=>{assert.equal(finalPrice(1499,{discountType:'amount',discountValue:200}),1299);assert.equal(finalPrice(1499,{discountType:'percentage',discountValue:15}),1274);assert.equal(finalPrice(100,{discountType:'amount',discountValue:500}),0);assert.equal(finalPrice(100,{}),100);});
test('quick sale accepts unknown cost without needing a product or SKU',()=>{const sale=saleSchema.parse({requestKey:'test-quick-sale',items:[{name:'Unlisted romper',price:2000,quantity:2}],payments:[{method:'cash',amount:4000}],cashTendered:4000});assert.equal(sale.items[0].variantId,undefined);assert.equal(sale.items[0].cost,undefined);});
test('removed payment method is rejected on the server',()=>{assert.equal(saleSchema.safeParse({requestKey:'test-invalid-payment',items:[{name:'Shirt',price:100,quantity:1}],payments:[{method:'card',amount:100}]}).success,false);});
test('six financial metrics use authoritative posted account activity',()=>{const result=financials([{code:'4000',type:'income',debit:0,credit:7000},{code:'5000',type:'expense',debit:1000,credit:0},{code:'5190',type:'expense',debit:500,credit:0}],3000);assert.deepEqual(result,{Sales:7000,Expenses:500,Liabilities:3000,COGS:1000,'Gross Profit':6000,'Net Profit':5500});});
