package com.mak.weather.prediction

import org.apache.spark.ml.classification.RandomForestClassifier
import org.apache.spark.ml.regression.RandomForestRegressor
import org.apache.spark.ml.feature.VectorAssembler
import org.apache.spark.sql.{SparkSession, Row}
import org.apache.spark.sql.functions._
import org.apache.spark.ml.linalg.Vectors

import com.mak.weather.domain.{Condition, Position}
import com.mak.weather.station.LocalTime

import scala.util.Random

object Predictor {

  lazy val spark: SparkSession = SparkSession.builder()
    .master("local[*]")
    .appName("WeatherPredictor")
    .config("spark.ui.enabled", "false")
    .config("spark.driver.host", "localhost")
    .getOrCreate()

  import spark.implicits._

  val ROOT = "src/main/resources/trainingData/"

  def loadLibSVM(fileName: String): org.apache.spark.sql.DataFrame = {
    spark.read.format("libsvm").load(ROOT + fileName + ".txt")
  }

  lazy val models: Map[String, Either[
    org.apache.spark.ml.classification.RandomForestClassificationModel,
    org.apache.spark.ml.regression.RandomForestRegressionModel]] = buildModels()

  def buildModels() = {
    val condDF = loadLibSVM("Condition")
    val tempDF  = loadLibSVM("Temperature")
    val presDF  = loadLibSVM("Pressure")
    val humDF   = loadLibSVM("Humidity")

    val (condTrain, _) = { val s = condDF.randomSplit(Array(0.7, 0.3), seed = 123); (s(0), s(1)) }
    val (tempTrain, _) = { val s = tempDF.randomSplit(Array(0.7, 0.3), seed = 123); (s(0), s(1)) }
    val (presTrain, _) = { val s = presDF.randomSplit(Array(0.7, 0.3), seed = 123); (s(0), s(1)) }
    val (humTrain,  _) = { val s = humDF.randomSplit(Array(0.7, 0.3), seed = 123); (s(0), s(1)) }

    val condModel = new RandomForestClassifier()
      .setNumTrees(20).setMaxDepth(7).setImpurity("gini")
      .fit(condTrain)

    val tempModel = new RandomForestRegressor()
      .setNumTrees(20).setMaxDepth(7).setImpurity("variance")
      .fit(tempTrain)

    val presModel = new RandomForestRegressor()
      .setNumTrees(20).setMaxDepth(7).setImpurity("variance")
      .fit(presTrain)

    val humModel = new RandomForestRegressor()
      .setNumTrees(20).setMaxDepth(7).setImpurity("variance")
      .fit(humTrain)

    Map(
      "Condition"   -> Left(condModel),
      "Temperature" -> Right(tempModel),
      "Pressure"    -> Right(presModel),
      "Humidity"    -> Right(humModel)
    )
  }

  def predict(localTime: LocalTime, position: Position): Map[String, Double] = {
    val noise = Random.nextInt(3) - 1 // -1, 0, or 1
    val dayOfWeek = localTime.localDateTime.getDayOfWeek.getValue + noise

    val featVec = Vectors.dense(position.latitude, position.longitude, position.elevation, dayOfWeek.toDouble)
    val df = spark.createDataFrame(Seq(Tuple1(featVec))).toDF("features")

    val condPred = models("Condition").left.get.transform(df).select("prediction").first().getDouble(0)
    val tempPred = models("Temperature").right.get.transform(df).select("prediction").first().getDouble(0)
    val presPred = models("Pressure").right.get.transform(df).select("prediction").first().getDouble(0)
    val humPred  = models("Humidity").right.get.transform(df).select("prediction").first().getDouble(0)

    Map(
      "Condition"   -> condPred,
      "Temperature" -> tempPred,
      "Pressure"    -> presPred,
      "Humidity"    -> humPred
    )
  }
}
