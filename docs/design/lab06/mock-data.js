// Mock data for the two Lab 06 design options (prototypes only; the app uses the real API).
window.MOCK = {
  table: 5,
  categories: [
    { name: 'Món chính', items: [
      { name: 'Phở bò tái', description: 'Bánh phở, bò tái, hành, nước dùng hầm 12 tiếng', price: 55000 },
      { name: 'Bún chả Hà Nội', description: 'Chả nướng than hoa, bún, rau sống', price: 50000 },
      { name: 'Cơm tấm sườn bì', description: 'Sườn nướng, bì, chả trứng', price: 45000 },
    ]},
    { name: 'Khai vị', items: [
      { name: 'Gỏi cuốn tôm thịt', description: '2 cuốn, nước chấm tương đậu', price: 30000 },
      { name: 'Chả giò', description: '4 cuốn chiên giòn', price: 35000, soldOut: true },
    ]},
    { name: 'Đồ uống', items: [
      { name: 'Trà đá', description: null, price: 5000 },
      { name: 'Cà phê sữa đá', description: 'Phin truyền thống', price: 25000 },
    ]},
  ],
  cart: [{ name: 'Phở bò tái', quantity: 2, price: 55000 }, { name: 'Trà đá', quantity: 2, price: 5000 }],
};
window.fmt = (n) => n.toLocaleString('vi-VN') + ' ₫';
