import mongoose from "mongoose";

class HealthRepository {
  isDatabaseConnected() {
    return mongoose.connection.readyState === 1;
  }
}

export default new HealthRepository();
