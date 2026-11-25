import bcrypt from "bcrypt";

export const createHash = (password) => {
  return bcrypt.hash(password, 10);
};

export const isValidPassword = (user, password) => {
  return bcrypt.compare(password, user.password);
};
