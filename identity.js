const payment = Object.freeze({ vodafone: "01060998883", instapay: "01280522844" });
const owners = Object.freeze([payment.vodafone, payment.instapay]);
module.exports = { payment, owners };
