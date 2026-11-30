package com.mak.weather.station

import com.mak.weather.domain.Position
import com.mak.weather.prediction.Predictor
import java.io.{BufferedReader, InputStreamReader}
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

/**
 * CLI & persistent bridge entry point called by Node.js:
 *   Single-shot: java ... com.mak.weather.station.SparkCLI <lat> <lon> <elev> [ISO8601_time]
 *   Daemon mode: java ... com.mak.weather.station.SparkCLI --server
 *
 * Prints pipeline string to stdout:
 *   SparkML|Lat,Lon,Elev|Timestamp|Condition|+Temp|Pressure|Humidity
 */
object SparkCLI {

  private val fmt = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss")

  def formatPrediction(lat: Double, lon: Double, elev: Double, ts: String): String = {
    val position   = Position(lat, lon, elev)
    val localTime  = LocalTime(ts)
    val prediction = Predictor.predict(localTime, position)

    val condInt  = prediction("Condition").toInt
    val condName = condInt match {
      case 0 => "Rain"
      case 1 => "Snow"
      case 2 => "Sunny"
      case _ => "Unknown"
    }
    val temp = prediction("Temperature")
    val pres = prediction("Pressure")
    val hum  = prediction("Humidity")

    s"SparkML|%.4f,%.4f,%.2f|%s|%s|%+.2f|%.2f|%.2f".format(
      lat, lon, elev, ts, condName, temp, pres, hum
    )
  }

  def main(args: Array[String]): Unit = {
    if (args.length >= 1 && args(0) == "--server") {
      // Suppress verbose Spark logs on stdout/stderr after init if log4j-core is available
      try { Predictor.spark.sparkContext.setLogLevel("ERROR") } catch { case _: Throwable => }
      // Force lazy models to build once at startup
      val _ = Predictor.models
      println("SPARK_READY")
      Console.out.flush()

      val reader = new BufferedReader(new InputStreamReader(System.in))
      var line = reader.readLine()
      while (line != null) {
        val trimmed = line.trim
        if (trimmed == "EXIT" || trimmed == "QUIT") {
          Predictor.spark.stop()
          return
        }
        if (trimmed.nonEmpty) {
          try {
            val parts = trimmed.split("\\s+")
            val lat  = parts(0).toDouble
            val lon  = parts(1).toDouble
            val elev = parts(2).toDouble
            val ts   = if (parts.length >= 4) parts(3) else LocalDateTime.now().format(fmt)
            println(formatPrediction(lat, lon, elev, ts))
          } catch {
            case ex: Throwable =>
              println(s"ERROR|${ex.getMessage}")
          }
          Console.out.flush()
        }
        line = reader.readLine()
      }
      Predictor.spark.stop()
    } else if (args.length >= 3) {
      try { Predictor.spark.sparkContext.setLogLevel("ERROR") } catch { case _: Throwable => }
      val lat  = args(0).toDouble
      val lon  = args(1).toDouble
      val elev = args(2).toDouble
      val ts   = if (args.length >= 4) args(3) else LocalDateTime.now().format(fmt)

      println(formatPrediction(lat, lon, elev, ts))
      Predictor.spark.stop()
    } else {
      System.err.println("Usage: SparkCLI <latitude> <longitude> <elevation> [ISO8601_time] | --server")
      System.exit(1)
    }
  }
}
