import mongoose from "mongoose";

const productSchema = new mongoose.Schema({
  name: String,
  price: Number,
  img: String,
  category: String,
  subcat: String,
  aromas: [String],
  sexo: String
});

productSchema.index({"price":1,"_id":1});
productSchema.index({"price":-1,"_id":1});
productSchema.index({"category":1,"_id":1});
productSchema.index({"category":1,"price":1,"_id":1});
productSchema.index({"category":1,"price":-1,"_id":1});

export default mongoose.model("Product", productSchema);
