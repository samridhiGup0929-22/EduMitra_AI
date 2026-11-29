import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { ApiError } from "../middleware/errorHandler.js";

const TOKEN_ISSUER = "edumitra-api";
const TOKEN_AUDIENCE = "edumitra-client";
const TOKEN_ALGORITHM = "HS256";

function createToken(user) {
  return jwt.sign(
    {},
    process.env.JWT_SECRET,
    {
      algorithm: TOKEN_ALGORITHM,
      subject: user.id,
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
      expiresIn: process.env.JWT_EXPIRES_IN || "1h"
    }
  );
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };
}

export async function register(req, res, next) {
  try {
    const { name, email, password } = req.body;
    const user = new User({ name, email, password });

    await user.save();

    res.status(201).json({
      message: "Registration successful.",
      token: createToken(user),
      user: publicUser(user)
    });
  } catch (error) {
    next(error);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).select("+password");
    const passwordMatches = user
      ? await bcrypt.compare(password, user.password)
      : false;

    if (!passwordMatches) {
      throw new ApiError(401, "Invalid email or password.");
    }

    res.status(200).json({
      message: "Login successful.",
      token: createToken(user),
      user: publicUser(user)
    });
  } catch (error) {
    next(error);
  }
}
